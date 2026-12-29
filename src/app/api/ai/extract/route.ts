import { handle } from "@/server/ai";
import { Body, run } from "@/lib/ai/tasks/extract";

export const runtime = "nodejs";
export const maxDuration = 300;

export const POST = (req: Request) => handle(req, Body, run, 20_000_000);
