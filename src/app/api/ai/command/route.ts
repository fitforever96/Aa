import { handle } from "@/server/ai";
import { Body, run } from "@/lib/ai/tasks/command";

export const runtime = "nodejs";
export const maxDuration = 120;

export const POST = (req: Request) => handle(req, Body, run);
