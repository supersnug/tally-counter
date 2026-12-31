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
import { X } from 'lucide-react';
import { SettingToggle } from '../../shared/components/SettingToggle';
import { FocusDialog } from '../../shared/components/FocusDialog';

export function ImportPreview({ pendingImport, onCancel, onConfirm, onOptionChange }) {
  if (!pendingImport) return null;
  const { session, scope, options } = pendingImport;
  const title = scope === 'all' ? 'All Tally data' : scope === 'super' ? 'Tally Super settings' : 'Counter backup';
  return <FocusDialog title="Import preview" onClose={onCancel} className="backup-option-modal">
    <div className="modal-head"><div><span>IMPORT PREVIEW</span><h2>{title}</h2></div><button type="button" onClick={onCancel}><X /></button></div>
    <p>Exported {new Date(session.candidate.exportedAt).toLocaleString()}.</p>
    <p>Included sections: {session.candidate.included.join(', ') || 'none'}.</p>
    <p>Replace: {session.replacements.join(', ')}. Preserved: {session.excluded.join(', ')}.</p>
    {scope === 'counters' && session.candidate.sections.scripts && <SettingToggle checked={options.includeScripts} label="Import scripts" onChange={(checked) => onOptionChange('includeScripts', checked)} />}
    {scope === 'counters' && session.candidate.sections.counterCustomizations && <SettingToggle checked={options.includeCounterCustomizations} label="Import counter customizations" onChange={(checked) => onOptionChange('includeCounterCustomizations', checked)} />}
    {options.includeScripts && <p role="alert">Included scripts are untrusted personal data and are not encrypted.</p>}
    <div className="modal-footer"><button type="button" className="cancel" onClick={onCancel}>Cancel</button><button type="button" className="save" onClick={onConfirm}>Confirm import</button></div>
  </FocusDialog>;
}
