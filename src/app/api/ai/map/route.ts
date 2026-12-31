import { handle } from "@/server/ai";
import { Body, run } from "@/lib/ai/tasks/map";

export const runtime = "nodejs";
export const maxDuration = 300;

export const POST = (req: Request) => handle(req, Body, run, 18_000_000);
