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
import { Suspense, useLayoutEffect, useState } from "react";
import { BrowserRouter, Route, Routes, useLocation, useSearchParams } from "react-router-dom";
import { AppProviders } from "./app/AppProviders";
import { MaintenanceGate } from "./features/maintenance/MaintenanceGate";
import { guardedRawWrite, guardedRawRead } from "./shared/persistence/guardedStorage";
import { ModalA11yManager } from "./shared/components/ModalA11yManager";
import { LandingPage } from "./pages/LandingPage";
import { CountersPage } from "./pages/CountersPage";
import { EmbedPage } from "./pages/EmbedPage";
import { GuidePage } from "./pages/GuidePage";
import { DeveloperGuidePage } from "./pages/DeveloperGuidePage";
import { NotFoundPage } from "./pages/NotFoundPage";

type ThemePageProps = {
  theme: string;
  onThemeChange: (theme: string) => void;
};

function RootPage({ theme }: Pick<ThemePageProps, "theme">) {
  const [params] = useSearchParams();
  return params.has("embedData") ? <EmbedPage params={params} /> : <LandingPage theme={theme} />;
}

function EmbedRoute() {
  const [params] = useSearchParams();
  return <EmbedPage params={params} />;
}

function GuideRoute(props: ThemePageProps) {
  return <GuidePage path={useLocation().pathname} {...props} />;
}

function DeveloperGuideRoute(props: ThemePageProps) {
  return <DeveloperGuidePage path={useLocation().pathname} {...props} />;
}

export default function App() {
  const embedOnly = window.location.pathname === "/embed" || (window.location.pathname === "/" && new URLSearchParams(window.location.search).has("embedData"));
  const [theme, setTheme] = useState(() => embedOnly ? "light" : guardedRawRead(localStorage, "tally-theme").value === "dark" ? "dark" : "light");
  useLayoutEffect(() => {
    if (embedOnly) return;
    guardedRawWrite(localStorage, "tally-theme", theme, guardedRawRead(localStorage, "tally-theme").value);
    document.documentElement.dataset.theme = theme;
  }, [embedOnly, theme]);

  const basePath = import.meta.env.BASE_URL.replace(/\/$/, "") || undefined;
  const themeProps = { theme, onThemeChange: setTheme };

  const content = (
      <BrowserRouter basename={basePath}>
        <MaintenanceGate>
          {(cloudSyncAllowed) => (
            <Suspense fallback={<div className="route-loading" role="status">Loading Tally…</div>}>
              <Routes>
                <Route path="/" element={<RootPage theme={theme} />} />
                <Route path="/embed" element={<EmbedRoute />} />
                <Route path="/counters" element={<CountersPage {...themeProps} cloudSyncAllowed={cloudSyncAllowed} />} />
                <Route path="/guide/*" element={<GuideRoute {...themeProps} />} />
                <Route path="/developers/*" element={<DeveloperGuideRoute {...themeProps} />} />
                <Route path="*" element={<NotFoundPage />} />
              </Routes>
            </Suspense>
          )}
        </MaintenanceGate>
      </BrowserRouter>
  );
  return embedOnly ? <><ModalA11yManager />{content}</> : <AppProviders><ModalA11yManager />{content}</AppProviders>;
}
