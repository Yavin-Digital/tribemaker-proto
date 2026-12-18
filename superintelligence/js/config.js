/* The Tribe Maker - AI webinar funnel. Front-end settings.
 *
 * 1) Webinar facts (date, time, timezone, TENTATIVE flag, platform, seat cap, price) live in ONE file:
 *      config/event.json
 *    js/event.js renders them into every page; api-draft/lib/event.ts reads the same file for every email.
 *
 * 2) AI_TRAINING_API_BASE: the ONE place to point the forms at a backend.
 *   ""  (empty)  -> PREVIEW MODE. Nothing is sent anywhere. Forms validate, then show the next step.
 *   "https://thetribemaker.com/api/ai-training" -> LIVE MODE. Forms POST JSON to:
 *        {BASE}/apply    (apply.html)
 *        {BASE}/intake   (intake.html, with the signed token from the payment-confirmed email)
 *   Do not set this until the api-draft backend is deployed, its env vars are set, and this
 *   site's origin is listed in AI_TRAINING_ALLOWED_ORIGINS.
 */
window.AI_TRAINING_API_BASE = "/api/ai-training";
window.AI_TRAINING_EVENT_URL = "/superintelligence/config/event.json";

/* 3) Alternative offers under the apply form (js/offers.js). Each is ONE value; empty is safe.
 *   STRIPE_WALKTHROUGH_LINK: the Stripe Payment Link for the $97 1-hour AI walkthrough ("Book my call").
 *     ""  -> the button shows "Booking opens soon" in place. Nothing is charged, no dead link.
 *     "https://buy.stripe.com/..." -> the button goes to that checkout. In Stripe, set the link's
 *     After payment -> "Don't show confirmation page" -> https://thetribemaker.com/superintelligence/walkthrough
 *   WALKTHROUGH_BOOKING_URL: where a paid buyer picks the hour (shown on /superintelligence/walkthrough).
 *     ""  -> that page says online booking opens soon and that we will email them to set a time.
 */
window.STRIPE_WALKTHROUGH_LINK = "";
window.WALKTHROUGH_BOOKING_URL = "";
