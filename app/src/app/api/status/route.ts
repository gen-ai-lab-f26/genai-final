import { providers } from '@/lib/server/providers';
import { connection } from 'next/server';

/** Tells the UI which services are real and which are mocks (never exposes keys). */
export async function GET() {
  await connection();
  return Response.json(providers());
}
