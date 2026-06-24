import { dynamicTool, jsonSchema, type ToolSet } from 'ai';
import { BillingCycle, SubscriptionStatus } from '@prisma/client';
import { SubscriptionsService } from '@/modules/subscriptions/subscriptions.service';
import { DashboardService } from '@/modules/dashboard/dashboard.service';
import { VendorsService } from '@/modules/vendors/vendors.service';
import {
  CreateSubscriptionDto,
  UpdateSubscriptionDto,
} from '@/modules/subscriptions/dto/subscription.dto';

// JSON Schema shape accepted by the AI SDK's jsonSchema() helper.
type JsonSchema = Parameters<typeof jsonSchema>[0];

export interface ToolContext {
  userId: string;
  subscriptions: SubscriptionsService;
  dashboard: DashboardService;
  vendors: VendorsService;
}

// Small helper: a dynamic tool whose input is validated by a JSON schema at
// runtime but stays `unknown` at compile time. This keeps TypeScript's type
// instantiation bounded (full zod + static-tool inference across a large tool
// set otherwise explodes tsc memory), while preserving runtime validation.
function jtool<T>(
  description: string,
  schema: JsonSchema,
  execute: (input: T) => Promise<unknown>,
) {
  return dynamicTool({
    description,
    inputSchema: jsonSchema(schema),
    execute: (input: unknown) => execute(input as T),
  });
}

const NONE: JsonSchema = { type: 'object', properties: {}, additionalProperties: false };

/**
 * Builds the tenant-scoped tool registry for the assistant. Every tool closes
 * over `userId` so the model can never act on another user's data, and each
 * delegates to an existing domain service (no duplicated business logic).
 */
export function buildAssistantTools(ctx: ToolContext): ToolSet {
  const { userId, subscriptions, dashboard, vendors } = ctx;

  return {
    get_spend_summary: jtool(
      'Get the financial overview: monthly/yearly spend, active subscription count, upcoming renewals, and potential savings — all in the user base currency.',
      NONE,
      () => dashboard.summary(userId),
    ),

    get_spend_by_category: jtool(
      'Break down monthly spend by category (for "where does my money go" questions).',
      NONE,
      () => dashboard.spendByCategory(userId),
    ),

    get_spend_trend: jtool<{ months?: number }>(
      'Monthly spend trend over the last N months from payment history.',
      {
        type: 'object',
        properties: { months: { type: 'integer', minimum: 1, maximum: 36 } },
        additionalProperties: false,
      },
      ({ months }) => dashboard.spendTrend(userId, months ?? 12),
    ),

    get_upcoming_renewals: jtool<{ days?: number }>(
      'List subscriptions renewing within the next N days.',
      {
        type: 'object',
        properties: { days: { type: 'integer', minimum: 1, maximum: 365 } },
        additionalProperties: false,
      },
      ({ days }) => dashboard.upcomingRenewals(userId, days ?? 30),
    ),

    get_spending_ranking: jtool(
      'Where the user spends the most and least money (ranked subscriptions).',
      NONE,
      () => dashboard.spendingRanking(userId),
    ),

    find_unused_subscriptions: jtool<{ thresholdDays?: number }>(
      'Find subscriptions not used within a threshold of days — candidates to pause or cancel for savings.',
      {
        type: 'object',
        properties: { thresholdDays: { type: 'integer', minimum: 1, maximum: 365 } },
        additionalProperties: false,
      },
      ({ thresholdDays }) => dashboard.unused(userId, thresholdDays ?? 30),
    ),

    list_subscriptions: jtool<{ status?: SubscriptionStatus; search?: string }>(
      'List the user subscriptions, optionally filtered by status or search text.',
      {
        type: 'object',
        properties: {
          status: { type: 'string', enum: Object.values(SubscriptionStatus) },
          search: { type: 'string' },
        },
        additionalProperties: false,
      },
      ({ status, search }) =>
        subscriptions.findAll(userId, { status, search, page: 1, pageSize: 100 }),
    ),

    suggest_savings: jtool<{ subscriptionId: string }>(
      'Suggest cheaper alternatives for a subscription using the vendor catalog. Provide the subscription id.',
      {
        type: 'object',
        properties: { subscriptionId: { type: 'string' } },
        required: ['subscriptionId'],
        additionalProperties: false,
      },
      async ({ subscriptionId }) => {
        const sub = await subscriptions.findOne(userId, subscriptionId);
        if (!sub.vendorId) {
          return { message: 'No linked vendor; cannot suggest alternatives.', alternatives: [] };
        }
        const alternatives = await vendors.alternatives(sub.vendorId);
        return {
          current: { name: sub.name, amount: Number(sub.amount), currency: sub.currency },
          alternatives,
        };
      },
    ),

    create_subscription: jtool<CreateSubscriptionDto>(
      'Create a new subscription for the user. Use ISO currency codes and an ISO date (YYYY-MM-DD) for startDate.',
      {
        type: 'object',
        properties: {
          name: { type: 'string' },
          amount: { type: 'number', exclusiveMinimum: 0 },
          currency: { type: 'string', minLength: 3, maxLength: 3 },
          billingCycle: { type: 'string', enum: Object.values(BillingCycle) },
          startDate: { type: 'string', description: 'ISO date YYYY-MM-DD' },
          nextRenewalDate: { type: 'string' },
          categoryId: { type: 'string' },
          vendorId: { type: 'string' },
          customIntervalDays: { type: 'integer', minimum: 1 },
        },
        required: ['name', 'amount', 'currency', 'billingCycle', 'startDate'],
        additionalProperties: false,
      },
      (input) => subscriptions.create(userId, input),
    ),

    update_subscription: jtool<{ subscriptionId: string } & Record<string, unknown>>(
      'Update fields of an existing subscription by id.',
      {
        type: 'object',
        properties: {
          subscriptionId: { type: 'string' },
          amount: { type: 'number', exclusiveMinimum: 0 },
          currency: { type: 'string', minLength: 3, maxLength: 3 },
          billingCycle: { type: 'string', enum: Object.values(BillingCycle) },
          nextRenewalDate: { type: 'string' },
          notes: { type: 'string' },
        },
        required: ['subscriptionId'],
        additionalProperties: false,
      },
      ({ subscriptionId, ...rest }) =>
        subscriptions.update(userId, subscriptionId, rest as UpdateSubscriptionDto),
    ),

    cancel_subscription: jtool<{ subscriptionId: string }>(
      'Cancel a subscription by id (sets its status to CANCELLED).',
      {
        type: 'object',
        properties: { subscriptionId: { type: 'string' } },
        required: ['subscriptionId'],
        additionalProperties: false,
      },
      ({ subscriptionId }) =>
        subscriptions.setStatus(userId, subscriptionId, SubscriptionStatus.CANCELLED),
    ),
  };
}
