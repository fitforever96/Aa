import { handle } from "@/server/ai";
import { Body, run } from "@/lib/ai/tasks/talk";

export const runtime = "nodejs";
export const maxDuration = 300;

export const POST = (req: Request) => handle(req, Body, run);
