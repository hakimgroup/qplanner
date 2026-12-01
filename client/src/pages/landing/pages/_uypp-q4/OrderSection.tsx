/**
 * "Choose your direction" — the closing block. A card per creative direction,
 * offering the only two things a practice can do with it: order that direction, or
 * go back up and look at its artwork properly.
 *
 * "See the visuals" is a real anchor to #artwork, not a scripted scroll — the
 * browser then handles the sticky-header offset and reduced-motion for free. The
 * click handler only switches route first, so the placements are already showing
 * the right direction by the time the jump lands.
 */
import { useCampaign } from "./CampaignShell";
import { campaignLink, isMail, MARKETING_LINK} from "./links";
import { Cta } from "./Cta";
import { isPlaceholder } from "./types";
import type { Route } from "./types";
import type { ReactNode } from "react";

/** First real image in a route's placements, ignoring empty slots. The evergreen
 *  campaigns have real artwork but no route-level `visual`, so fall back to this
 *  rather than captioning a finished page "Creative to come". */
function firstImage(r: Route): string | null {
	for (const group of r.placements ?? []) {
		for (const item of group.items) {
			if (!isPlaceholder(item)) return item.img;
		}
	}
	return null;
}

/**
 * `note` replaces the standard lead where a campaign needs to say something the
 * generic wording cannot. Festive Windows uses it to separate the two things a
 * practice might want: advice on a custom window, which is a conversation, and
 * ordering posters, which is a button.
 */
export function OrderSection({
	note,
	footText,
	title,
	cardAction,
}: {
	note?: ReactNode;
	footText?: ReactNode;
	title?: string;
	/**
	 * What a card's button does where the route's own `order` is an in-page
	 * anchor. The gifting page points "See campaign options below" at its
	 * supplier rows — right from the route panel, which sits above them, and
	 * wrong from here, which sits below. Routes with a real destination (a
	 * planner card, a form) keep it: gift cards sit beside gifting on the same
	 * page and must still order from the planner.
	 */
	cardAction?: { label: string; href: string };
} = {}) {
	const { routes, setActive, id, multi } = useCampaign();
	const href = campaignLink(id);
	// A campaign whose destination is an email has no planner entry yet, so the
	// closing line must not promise one.
	const byMail = isMail(href);
	const hasCarousel = routes.some((r) => (r.placements ?? []).length > 0);

	return (
		<section className="section section--order" id="order">
			<div className="wrap">
				<div className="section-head reveal">
					<div>
						<h2 className="display section-head__title">
							{title ?? (multi ? "Choose your direction" : "Get this campaign")}
						</h2>
						<p className="lead">
							{note ?? (byMail
								? multi
									? "Pick the direction you want to run and email it over — this campaign is still being set up in the Marketing Planner. Not decided? Take another look at the artwork first."
									: "Email the marketing team to order it — this campaign is still being set up in the Marketing Planner."
								: multi
								? "Pick the direction you want to run and we'll take you straight to it in your Marketing Planner, where you confirm print choices. Not decided? Take another look at the artwork first."
								: "Order it in your Marketing Planner, where you confirm print choices. Artwork follows shortly after.")}
						</p>
					</div>
				</div>

				<div className="order__grid" data-count={routes.length > 3 ? "3" : String(routes.length)}>
					{routes.map((r) => {
						const shot = r.orderImage ?? r.visual ?? firstImage(r);
						// A toolkit route orders itself; a Q4 creative route orders the
						// campaign it belongs to. See Route.order.
						const anchored = !!cardAction && !!r.order?.href.startsWith("#");
						const routeHref = anchored ? cardAction.href : r.order?.href ?? href;
						return (
							<article className="order__card reveal" key={r.id}>
								<div className="order__media">
									{shot ? (
										<img src={shot} alt={r.name} loading="lazy" />
									) : (
										<div className="ph-block">
											<span>Creative to come</span>
										</div>
									)}
								</div>
								<div className="order__body">
									<h3 className="order__title">{r.name}</h3>
									<div className="order__actions">
										<Cta href={routeHref} className="btn--block">
											{(anchored ? cardAction.label : r.order?.label) ??
												(multi ? "Select this direction" : "Select this campaign")}
										</Cta>
										{hasCarousel ? (
											<a
												className="btn btn--ghost-light btn--block"
												href="#artwork"
												onClick={() => setActive(r)}
											>
												See the visuals
											</a>
										) : null}
									</div>
								</div>
							</article>
						);
					})}
				</div>

				<div className="order__foot reveal">
					{byMail ? (
						<>
							<p className="order__foot-text">
								This campaign is being set up in the Marketing Planner. Until it is there,
								email the marketing team and they will get it onto your plan.
							</p>
							<Cta href={href} className="btn--ghost-light">
								Email the marketing team
							</Cta>
						</>
					) : (
						<>
							<p className="order__foot-text">
								{footText ??
									"Already know what you want? Go straight to this campaign in your Marketing Planner."}
							</p>
							<Cta href={href} className="btn--ghost-light">
								Open in the planner
							</Cta>
							<p className="fineprint">
								Trouble connecting? Email{" "}
								<a href={MARKETING_LINK}>marketing@hakimgroup.co.uk</a>
							</p>
						</>
					)}
				</div>
			</div>
		</section>
	);
}
