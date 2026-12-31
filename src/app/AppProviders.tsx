/*
 * This file is part of Tally.
 *
 * Copyright (C) 2026 Tally contributors
 *
 * Tally is free software: you can redistribute it and/or modify
 * it under the terms of the GNU Affero General Public License as
 * published by the Free Software Foundation, version 3 of the
 * License.
 *
 * Tally is distributed in the hope that it will be useful,
 * but WITHOUT ANY WARRANTY; without even the implied warranty of
 * MERCHANTABILITY or FITNESS FOR A PARTICULAR PURPOSE. See the
 * GNU Affero General Public License for more details.
 *
 * You should have received a copy of the GNU Affero General Public License
 * along with Tally. If not, see <https://www.gnu.org/licenses/>.
 */
import type { ReactNode } from "react";
import { Analytics } from "@vercel/analytics/react";
import { SpeedInsights } from "@vercel/speed-insights/react";
import { allowlistedAnalyticsPayload } from "../lib/analytics";

const safeAnalyticsEvent = (event: { type: 'pageview'; url: string }) => {
  const route = new URL(event.url, window.location.origin).pathname;
  return { ...event, url: allowlistedAnalyticsPayload("route_view", route).route };
};

export function AppProviders({ children }: { children: ReactNode }) {
  return (
    <>
      {children}
      <Analytics beforeSend={safeAnalyticsEvent} />
      <SpeedInsights />
    </>
  );
}
