import { inspectOperations } from '@/lib/operations/supervisor-service';

export const runtime = 'nodejs';
export const maxDuration = 60;
export const dynamic = 'force-dynamic';
export const GET = (request: Request) => inspectOperations(request);
