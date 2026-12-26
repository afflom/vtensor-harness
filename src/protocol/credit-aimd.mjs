import { policy } from '../prism/admission.mjs';
import { DEFAULT_AIMD } from './constants.mjs';

/**
 * Deterministic Credit-AIMD prefetch & backpressure controller
 * aligned with uor.flow-control.v1.
 */
export class CreditAimdController {
  constructor(opts = {}) {
    this.minCredits = Math.max(policy.minCredits, opts.minCredits ?? DEFAULT_AIMD.minCredits);
    this.maxCredits = Math.min(policy.maxCredits, opts.maxCredits ?? DEFAULT_AIMD.maxCredits);
    if (this.minCredits > this.maxCredits) throw new Error('Invalid Prism credit range');
    this.additiveIncrease = opts.additiveIncrease ?? DEFAULT_AIMD.additiveIncrease;
    this.multiplicativeDecrease = opts.multiplicativeDecrease ?? DEFAULT_AIMD.multiplicativeDecrease;
    this.stallThresholdMs = opts.stallThresholdMs ?? DEFAULT_AIMD.stallThresholdMs;

    this.window = Math.max(this.minCredits, Math.min(this.maxCredits, policy.credits,
      opts.initialCredits ?? DEFAULT_AIMD.initialCredits));
    this.inFlight = 0;
    this.stats = {
      dispatched: 0,
      confirmed: 0,
      backpressureEvents: 0,
      rejected: 0,
    };
  }

  availableCredits() {
    return Math.max(0, Math.floor(this.window) - this.inFlight);
  }

  canDispatch() {
    return this.availableCredits() > 0;
  }

  onDispatch() {
    if (!this.canDispatch()) {
      throw new Error('CreditAimdController: no available credits to dispatch');
    }
    this.inFlight += 1;
    this.stats.dispatched += 1;
    return this.snapshot();
  }

  onConfirm({ stallMs = 0 } = {}) {
    this.inFlight = Math.max(0, this.inFlight - 1);
    this.stats.confirmed += 1;
    if (stallMs <= this.stallThresholdMs) {
      this.window = Math.min(this.maxCredits, this.window + this.additiveIncrease);
    }
    return this.snapshot();
  }

  onBackpressure() {
    this.inFlight = Math.max(0, this.inFlight - 1);
    this.stats.backpressureEvents += 1;
    this.window = Math.max(this.minCredits, Math.floor(this.window * this.multiplicativeDecrease));
    return this.snapshot();
  }

  onReject() {
    this.inFlight = Math.max(0, this.inFlight - 1);
    this.stats.rejected += 1;
    this.window = Math.max(this.minCredits, Math.floor(this.window * this.multiplicativeDecrease));
    return this.snapshot();
  }

  snapshot() {
    return {
      window: this.window,
      inFlight: this.inFlight,
      available: this.availableCredits(),
      stats: { ...this.stats },
    };
  }
}
