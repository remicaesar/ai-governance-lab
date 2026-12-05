import { classify, summarise } from "./llm";

type Customer = { id: string; email: string; plan: string };

export async function summariseTicket(customer: Customer, body: string) {
  const prompt = `Customer ${customer.email} wrote: ${body}`;
  return summarise(prompt);
}

export async function triageTicket(customer: Customer, body: string) {
  const { email: _dropped, ...safe } = customer;
  return classify(JSON.stringify({ customer: safe, body }));
}
