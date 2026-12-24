import type Anthropic from '@anthropic-ai/sdk';
import type { Account, Category, Currency, TxType } from '../../shared/types';

export interface ExtractedTx {
  type: TxType;
  amount: number | null;
  currency: Currency;
  account: string | null;
  toAccount: string | null;
  toAmount: number | null;
  toCurrency: Currency | null;
  category: string | null;
  description: string;
  date: string;
  uncertain: boolean;
}
/** Visible (non-hidden) accounts and categories only. */
export interface ExtractContext {
  today: string;
  postDate: string;
  accounts: Account[];
  categories: Category[];
}
export interface ExtractInput {
  text: string | null;
  image: { base64: string; mediaType: 'image/jpeg' | 'image/png' } | null;
}

export const LENT_ACCOUNT = 'Lent / Borrowed';
const MODEL = 'claude-opus-5-5';

const nullable = (schema: object) => ({ anyOf: [schema, { type: 'null' }] });

function txSchema(ctx: ExtractContext) {
  const accounts = [...new Set([...ctx.accounts.map((a) => a.name), LENT_ACCOUNT])];
  const categories = ctx.categories.map((c) => c.name);
  const currency = { type: 'string', enum: ['UZS', 'USD'] };
  return {
    type: 'object',
    additionalProperties: false,
    required: ['type', 'amount', 'currency', 'account', 'toAccount', 'toAmount', 'toCurrency', 'category', 'description', 'date', 'uncertain'],
    properties: {
      type: { type: 'string', enum: ['expense', 'income', 'transfer'] },
      amount: nullable({ type: 'number' }),
      currency,
      account: nullable({ type: 'string', enum: accounts }),
      toAccount: nullable({ type: 'string', enum: accounts }),
      toAmount: nullable({ type: 'number' }),
      toCurrency: nullable(currency),
      category: nullable({ type: 'string', enum: categories }),
      description: { type: 'string' },
      date: { type: 'string', description: 'YYYY-MM-DD' },
      uncertain: { type: 'boolean' },
    },
  };
}

export function buildSystemPrompt(ctx: ExtractContext): string {
  const accounts = ctx.accounts.map((a) => `- ${a.name} (${a.currency}, ${a.kind})`).join('\n');
  const expense = ctx.categories.filter((c) => c.type === 'expense').map((c) => c.name).join(', ');
  const income = ctx.categories.filter((c) => c.type === 'income').map((c) => c.name).join(', ');
  return `You turn one person's money notes into transactions for their personal finance tracker.
Notes come from a Telegram channel: typed text, voice transcripts or photos (receipts, price tags, goods). They may be in Uzbek (Latin or Cyrillic), Russian, English or a mix.

Today is ${ctx.today}. The note was posted on ${ctx.postDate}.

Accounts:
${accounts}
- ${LENT_ACCOUNT} (money lent to or borrowed from other people)

Expense categories: ${expense}
Income categories: ${income}

Rules:
- Write description in short, plain English (2 to 5 words, e.g. "Lunch", "Taxi to work", "Korzinka groceries"). Keep shop and brand names as they are.
- Amounts: "ming", "минг", "тыс", "тысяч", "k" mean thousand; "mln", "million", "млн", "миллион" mean million. "$", "dollar", "доллар", "usd" mean USD. Otherwise the currency is UZS.
- date is the post date unless the note says otherwise ("yesterday", "kecha", "вчера" = the day before the post date).
- One note can contain several items: return one transaction per item. On a receipt, return one transaction for the total, not one per line.
- type "transfer" is money moving between the person's own accounts: currency exchange, cash to card or back, putting money into or taking it out of savings or investments. Use account for the source and toAccount for the destination, with toAmount and toCurrency for what arrived (for an exchange, both sides). Transfers have category null.
- Lending money to someone is a transfer to "${LENT_ACCOUNT}"; borrowing is a transfer from "${LENT_ACCOUNT}"; being paid back or paying back reverses it ("qarz", "долг", "lent", "borrowed").
- account: the account the note names ("karta"/"card"/"карта" = card account, "naqd"/"cash"/"наличные" = cash account, dollars usually mean the USD cash account). If the note does not say, use null.
- category: pick the best match from the lists for expenses and income; null only if none fits at all.
- Never invent an amount. If no amount is visible or said (for example a photo of goods without a price), set amount null and uncertain true. If you are not sure about the number, set uncertain true.
- If the note is not about money at all, return an empty list.`;
}

/* eslint-disable @typescript-eslint/no-explicit-any -- SDK response blocks */
async function ask(client: Anthropic, system: string, content: any[], schema: object): Promise<any> {
  const res: any = await client.beta.messages.create({
    model: MODEL,
    max_tokens: 4000,
    betas: ['server-side-fallback-2026-07-01'],
    fallbacks: 'default',
    output_config: { effort: 'low', format: { type: 'json_schema', schema } },
    system,
    messages: [{ role: 'user', content }],
  } as any);
  if (res.stop_reason === 'refusal') throw new Error('refused');
  if (res.stop_reason === 'max_tokens') throw new Error('reply too long');
  const text = res.content.filter((b: any) => b.type === 'text').map((b: any) => b.text).join('');
  return JSON.parse(text);
}

export async function extractTransactions(client: Anthropic, input: ExtractInput, ctx: ExtractContext): Promise<ExtractedTx[]> {
  const content: any[] = [];
  if (input.image) content.push({ type: 'image', source: { type: 'base64', media_type: input.image.mediaType, data: input.image.base64 } });
  content.push({ type: 'text', text: input.text ? `Note:\n${input.text}` : 'Note: (photo only, no text)' });
  const schema = { type: 'object', additionalProperties: false, required: ['transactions'], properties: { transactions: { type: 'array', items: txSchema(ctx) } } };
  const out = await ask(client, buildSystemPrompt(ctx), content, schema);
  return out.transactions as ExtractedTx[];
}

export async function applyEdit(client: Anthropic, current: ExtractedTx, instruction: string, ctx: ExtractContext): Promise<ExtractedTx> {
  const text = `Here is a saved transaction:\n${JSON.stringify(current)}\n\nThe person asks to change it: "${instruction}"\nReturn the whole transaction with only the requested changes applied. If they give an amount, set uncertain false.`;
  return (await ask(client, buildSystemPrompt(ctx), [{ type: 'text', text }], txSchema(ctx))) as ExtractedTx;
}
