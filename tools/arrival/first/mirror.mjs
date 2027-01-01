// Reverse placement in a second full block so every measured worker
// occupies every ordinal once, with no discarded samples.
import {trial} from '../trial.mjs';
await trial(import.meta.url,process.argv[2]);
