/**
 * @module sidepanel/ask/engines/types
 * @description The shape every Ask engine shares: what it is handed, and what
 * it hands back.
 *
 * An engine performs a verb's reads through the {@link AskApi} it is given —
 * the scheduler-routed slice of `useOktaApi`, so every request is rate-limited
 * and visible in the activity bar —
 * and settles on an {@link AskAnswer} or a {@link AskFailure} code. It never
 * throws for an expected outcome, and it never writes to Okta.
 */
import type { CoreApi } from '../../hooks/useOktaApi/core';
import type { UserAppsResult } from '../../hooks/useOktaApi/userOperations';
import type { QualificationSubjectResult } from '../../hooks/useOktaApi/qualificationSubject';
import type { OktaUserProfileSchema } from '../../../shared/schemas/okta';
import type { OktaUser } from '../../../shared/types';
import type { AskAnswer } from '../answers';
import type { AskFailure, AskProgress } from '../reducer';
import type { SlotMap } from '../slots';

/**
 * The slice of `useOktaApi` the engines read through. Structural, so a test
 * hands in a fake transport rather than the whole client.
 */
export interface AskApi {
  /** One scheduled request. */
  makeApiRequest: CoreApi['makeApiRequest'];
  /** Many reads as one tracked, cancellable operation. */
  runOperation: CoreApi['runOperation'];
  /** One user's app assignments, and whether the walk finished. */
  getUserApps: (userId: string) => Promise<UserAppsResult>;
  /** One user, validated whole, with their complete group list — what the rule evaluator needs. */
  loadQualificationSubject: (userId: string) => Promise<QualificationSubjectResult>;
  /** A group's whole roster; throws when a page fails or the walk is stopped. */
  getAllGroupMembers: (groupId: string, options?: { planId?: string }) => Promise<OktaUser[]>;
  /** The org's user-profile schema, or `null` when it could not be read. */
  getUserProfileSchema: () => Promise<OktaUserProfileSchema | null>;
}

/** What an engine is handed. */
export interface EngineContext {
  /** The scheduler-routed client slice. */
  api: AskApi;
  /** The connected org, scoping org-wide reads such as the rule inventory. */
  oktaOrigin: string | null | undefined;
  /** Report how far the run has got. */
  onProgress: (progress: AskProgress) => void;
}

/** How a run ended. */
export type EngineResult =
  { kind: 'answer'; answer: AskAnswer } | { kind: 'failed'; reason: AskFailure };

/**
 * One verb's engine. Called only with a ready sentence, so a required slot it
 * finds empty is a programming error and fails the run as `request-failed`
 * rather than throwing.
 */
export type AskEngine = (ctx: EngineContext, slots: SlotMap) => Promise<EngineResult>;
