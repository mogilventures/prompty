/* eslint-disable */
/**
 * Generated `api` utility.
 *
 * THIS CODE IS AUTOMATICALLY GENERATED.
 *
 * To regenerate, run `npx convex dev`.
 * @module
 */

import type {
  ApiFromModules,
  FilterApi,
  FunctionReference,
} from "convex/server";
import type * as ResendOTP from "../ResendOTP.js";
import type * as __tests___e2e from "../__tests__/e2e.js";
import type * as __tests___fixtures from "../__tests__/fixtures.js";
import type * as admin from "../admin.js";
import type * as ai from "../ai.js";
import type * as analytics from "../analytics.js";
import type * as auth from "../auth.js";
import type * as billing from "../billing.js";
import type * as billingMutations from "../billingMutations.js";
import type * as events from "../events.js";
import type * as game_generation from "../game/generation.js";
import type * as game_lifecycle from "../game/lifecycle.js";
import type * as game_phases from "../game/phases.js";
import type * as game_prompts from "../game/prompts.js";
import type * as game_roast from "../game/roast.js";
import type * as game_rounds from "../game/rounds.js";
import type * as game_scoring from "../game/scoring.js";
import type * as game_state from "../game/state.js";
import type * as game_voting from "../game/voting.js";
import type * as game from "../game.js";
import type * as generate_comedyDirector from "../generate/comedyDirector.js";
import type * as generate_externalPackageVersions from "../generate/externalPackageVersions.js";
import type * as generate_fal from "../generate/fal.js";
import type * as generate_generate from "../generate/generate.js";
import type * as generate_google from "../generate/google.js";
import type * as generate_lib from "../generate/lib.js";
import type * as generate_ogRecap from "../generate/ogRecap.js";
import type * as generate_openai from "../generate/openai.js";
import type * as generate_providers from "../generate/providers.js";
import type * as generate_roast from "../generate/roast.js";
import type * as http from "../http.js";
import type * as lib_authProviders from "../lib/authProviders.js";
import type * as lib_comedyLens from "../lib/comedyLens.js";
import type * as lib_constants from "../lib/constants.js";
import type * as lib_customDeck from "../lib/customDeck.js";
import type * as lib_e2eHttpGuard from "../lib/e2eHttpGuard.js";
import type * as lib_eventInquiry from "../lib/eventInquiry.js";
import type * as lib_events from "../lib/events.js";
import type * as lib_gameLogic from "../lib/gameLogic.js";
import type * as lib_gremlins from "../lib/gremlins.js";
import type * as lib_logger from "../lib/logger.js";
import type * as lib_moderation from "../lib/moderation.js";
import type * as lib_ogRecapMarkup from "../lib/ogRecapMarkup.js";
import type * as lib_pixelFont from "../lib/pixelFont.js";
import type * as lib_polarCheckout from "../lib/polarCheckout.js";
import type * as lib_polarWebhook from "../lib/polarWebhook.js";
import type * as lib_promptPacks from "../lib/promptPacks.js";
import type * as lib_quota from "../lib/quota.js";
import type * as lib_quotaUsage from "../lib/quotaUsage.js";
import type * as lib_roast from "../lib/roast.js";
import type * as notifications from "../notifications.js";
import type * as rooms_create from "../rooms/create.js";
import type * as rooms_customDecks from "../rooms/customDecks.js";
import type * as rooms_display from "../rooms/display.js";
import type * as rooms_helpers from "../rooms/helpers.js";
import type * as rooms_index from "../rooms/index.js";
import type * as rooms_join from "../rooms/join.js";
import type * as rooms_players from "../rooms/players.js";
import type * as rooms_settings from "../rooms/settings.js";
import type * as rooms_state from "../rooms/state.js";
import type * as users from "../users.js";

/**
 * A utility for referencing Convex functions in your app's API.
 *
 * Usage:
 * ```js
 * const myFunctionReference = api.myModule.myFunction;
 * ```
 */
declare const fullApi: ApiFromModules<{
  ResendOTP: typeof ResendOTP;
  "__tests__/e2e": typeof __tests___e2e;
  "__tests__/fixtures": typeof __tests___fixtures;
  admin: typeof admin;
  ai: typeof ai;
  analytics: typeof analytics;
  auth: typeof auth;
  billing: typeof billing;
  billingMutations: typeof billingMutations;
  events: typeof events;
  "game/generation": typeof game_generation;
  "game/lifecycle": typeof game_lifecycle;
  "game/phases": typeof game_phases;
  "game/prompts": typeof game_prompts;
  "game/roast": typeof game_roast;
  "game/rounds": typeof game_rounds;
  "game/scoring": typeof game_scoring;
  "game/state": typeof game_state;
  "game/voting": typeof game_voting;
  game: typeof game;
  "generate/comedyDirector": typeof generate_comedyDirector;
  "generate/externalPackageVersions": typeof generate_externalPackageVersions;
  "generate/fal": typeof generate_fal;
  "generate/generate": typeof generate_generate;
  "generate/google": typeof generate_google;
  "generate/lib": typeof generate_lib;
  "generate/ogRecap": typeof generate_ogRecap;
  "generate/openai": typeof generate_openai;
  "generate/providers": typeof generate_providers;
  "generate/roast": typeof generate_roast;
  http: typeof http;
  "lib/authProviders": typeof lib_authProviders;
  "lib/comedyLens": typeof lib_comedyLens;
  "lib/constants": typeof lib_constants;
  "lib/customDeck": typeof lib_customDeck;
  "lib/e2eHttpGuard": typeof lib_e2eHttpGuard;
  "lib/eventInquiry": typeof lib_eventInquiry;
  "lib/events": typeof lib_events;
  "lib/gameLogic": typeof lib_gameLogic;
  "lib/gremlins": typeof lib_gremlins;
  "lib/logger": typeof lib_logger;
  "lib/moderation": typeof lib_moderation;
  "lib/ogRecapMarkup": typeof lib_ogRecapMarkup;
  "lib/pixelFont": typeof lib_pixelFont;
  "lib/polarCheckout": typeof lib_polarCheckout;
  "lib/polarWebhook": typeof lib_polarWebhook;
  "lib/promptPacks": typeof lib_promptPacks;
  "lib/quota": typeof lib_quota;
  "lib/quotaUsage": typeof lib_quotaUsage;
  "lib/roast": typeof lib_roast;
  notifications: typeof notifications;
  "rooms/create": typeof rooms_create;
  "rooms/customDecks": typeof rooms_customDecks;
  "rooms/display": typeof rooms_display;
  "rooms/helpers": typeof rooms_helpers;
  "rooms/index": typeof rooms_index;
  "rooms/join": typeof rooms_join;
  "rooms/players": typeof rooms_players;
  "rooms/settings": typeof rooms_settings;
  "rooms/state": typeof rooms_state;
  users: typeof users;
}>;
export declare const api: FilterApi<
  typeof fullApi,
  FunctionReference<any, "public">
>;
export declare const internal: FilterApi<
  typeof fullApi,
  FunctionReference<any, "internal">
>;
