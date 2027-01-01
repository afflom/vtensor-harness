import {measure} from '../ready/suite.mjs';
import {verifySample} from './observe.mjs';
await measure(import.meta.url,'family-grant',verifySample);
