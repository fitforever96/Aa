import type { z } from "zod";
import { Wire as Command } from "../src/lib/ai/tasks/command";
import { Facts } from "../src/lib/ai/tasks/compose";
import { DesignWire } from "../src/lib/ai/tasks/design";
import { Out as Extract } from "../src/lib/ai/tasks/extract";
import { BriefWire, ScanWire } from "../src/lib/ai/tasks/field";
import { LookWire } from "../src/lib/ai/tasks/look";
import { DraftWire, PlaceWire, ReviseWire } from "../src/lib/ai/tasks/map";
import { Out as Negotiate } from "../src/lib/ai/tasks/negotiate";
import { Out as Recommend } from "../src/lib/ai/tasks/recommend";
import { Out as Reply } from "../src/lib/ai/tasks/reply";
import { StoryWire } from "../src/lib/ai/tasks/story";
import { StyleWire } from "../src/lib/ai/tasks/style";
import { Out as Write } from "../src/lib/ai/tasks/write";

/** Every answer format the app asks for, taken from its own source. Used by the unit tests and by the check against the real services. */
export const OUTPUTS: Record<string, z.ZodType> = { "proposal facts": Facts, "proposal wording": StoryWire, "page design": DesignWire, "picture check": LookWire, "style reference": StyleWire, negotiate: Negotiate, reply: Reply, command: Command, extract: Extract, recommend: Recommend, write: Write, "map drawing": DraftWire, "map change": ReviseWire, "map devices": PlaceWire, "territory scan": ScanWire, "site brief": BriefWire };
