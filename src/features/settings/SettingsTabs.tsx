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
import type { ReactNode } from 'react';

type SettingsTab = { id: string; label: ReactNode };

export function SettingsTabs({ tabs, selected, onSelect }: { tabs: SettingsTab[]; selected: string; onSelect: (id: string) => void }) {
  return <nav className="settings-tabs" aria-label="Settings sections">
    {tabs.map((tab) => <button key={tab.id} className={selected === tab.id ? 'active' : ''} onClick={() => onSelect(tab.id)}>{tab.label}</button>)}
  </nav>;
}
