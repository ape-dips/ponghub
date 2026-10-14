// PostToolUse (Edit|Write|MultiEdit): lint the file Claude just changed, so
// boundary, file-length and React Compiler violations come back immediately
// instead of at commit time. Silent when clean.
import { BIN, LINTABLE, clientRelative, feedBack, hasDeps, readHookInput, runNode, tail } from "./lib.mjs";

const input = readHookInput();
const rel = clientRelative(input.tool_input?.file_path ?? input.tool_response?.filePath);
if (!rel || !LINTABLE.test(rel) || !hasDeps) process.exit(0);

const { ok, output } = await runNode(BIN.eslint, ["--max-warnings", "0", "--no-warn-ignored", rel]);
if (!ok) {
  feedBack(`ESLint found problems in client/${rel}. Fix them now; each message says what to do instead:\n\n${tail(output, 60)}`);
}
