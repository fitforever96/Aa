import { handle } from "@/server/ai";
import { Body, run } from "@/lib/ai/tasks/negotiate";

export const runtime = "nodejs";
export const maxDuration = 180;

export const POST = (req: Request) => handle(req, Body, run);
