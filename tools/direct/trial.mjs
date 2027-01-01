import {trial} from '../arrival/trial.mjs';
await trial(import.meta.url,process.argv[5]==='mirror'?process.argv[2]:process.argv[3]);
