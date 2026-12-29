import { handle } from "@/server/ai";
import { Body, run } from "@/lib/ai/tasks/compose";

export const runtime = "nodejs";
export const maxDuration = 300;

export const POST = (req: Request) => handle(req, Body, run, 30_000_000);
