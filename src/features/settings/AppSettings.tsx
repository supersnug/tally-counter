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
import { useEffect, useRef, useState } from 'react';
import { Download, Upload, X } from 'lucide-react';
import { SettingChoice } from '../../shared/components/SettingsControls';
import { SettingToggle } from '../../shared/components/SettingToggle';
import { SuperSettings, SuperZoneContent } from '../tally-super/TallySuper';
import { createBackup } from './backup';
import { prepareImport } from './backupImport';
import { ImportPreview } from './ImportPreview';
import { FocusDialog } from '../../shared/components/FocusDialog';
import { SettingsTabs } from './SettingsTabs';

export function AppSettings({ counters, history, preferences, theme = 'light', superSettings, scripts, trash = [], folders = [], destinationRevision = '', onStartSuperEditor, onSuperSettings, onPreferences, onImport: onImportRequest, onThemeChange = (_theme: string) => {}, onClose }) {
  const [status, setStatus] = useState('');
  const [section, setSection] = useState('customize');
  const [includeCounterCustomizations, setIncludeCounterCustomizations] = useState(false);
  const [includeScripts, setIncludeScripts] = useState(false);
  const [counterTransferAction, setCounterTransferAction] = useState('');
  const [pendingImport, setPendingImport] = useState(null);
  const [selectedCounterIds, setSelectedCounterIds] = useState(() => new Set(counters.map((counter) => String(counter.id))));
  const counterImportRef = useRef(null);
  useEffect(() => {
    const activeIds = new Set(counters.map((counter) => String(counter.id)));
    setSelectedCounterIds((current) => {
      const next = new Set([...current].filter((id) => activeIds.has(id)));
      return next.size === current.size && [...next].every((id) => current.has(id)) ? current : next;
    });
  }, [counters]);
  const preference = (key, value) => onPreferences((current) => ({ ...current, [key]: value }));
  const exportData = (scope) => {
    const data = createBackup({ counters, trash, folders, preferences: { ...preferences, theme }, superSettings, scripts, counterCustomizations: superSettings.counterCustomizations }, scope === 'counters' ? 'counters' : scope === 'super' ? 'super' : 'all', { includeCounterCustomizations, includeScripts, selectedIds: [...selectedCounterIds] });
    const link = document.createElement('a');
    link.href = URL.createObjectURL(new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' }));
    link.download = `tally-${scope}-backup.json`;
    link.click();
    URL.revokeObjectURL(link.href);
  };
  const importData = async (event, scope) => {
    const file = event.target.files?.[0];
    if (!file) return;
    try {
      const selectedScope = scope === 'counters' ? 'counters' : scope === 'super' ? 'super' : 'all';
      const session = prepareImport(JSON.parse(await file.text()), selectedScope, destinationRevision);
      setPendingImport({ session, compatible: session, scope, options: { includeCounterCustomizations: Boolean(session.candidate.sections.counterCustomizations), includeScripts: Boolean(session.candidate.sections.scripts) } });
    } catch (error) { setStatus(error instanceof SyntaxError ? 'That file is not valid JSON.' : error.message); }
    finally { event.target.value = ''; if (scope === 'counters') setCounterTransferAction(''); }
  };
  const confirmImport = async () => {
    if (!pendingImport) return;
    const imported = await onImportRequest(pendingImport.compatible, pendingImport.options);
    if (imported) {
      if (pendingImport.session.scope === 'all' && pendingImport.session.candidate.sections.preferences?.theme) onThemeChange(pendingImport.session.candidate.sections.preferences.theme);
      setStatus(`${pendingImport.scope === 'all' ? 'All data' : pendingImport.scope === 'super' ? 'Tally Super' : 'Counter'} import complete.`);
    }
    setPendingImport(null);
  };
  return <>
    <FocusDialog title="App settings" onClose={onClose} className={`utility-modal settings-modal ${section === 'super' ? 'super-open' : ''}`}>
        <div className="modal-head"><div><span>APP SETTINGS</span><h2>Make Tally yours</h2></div><button onClick={onClose}><X /></button></div>
        <SuperZoneContent zone="settings" items={superSettings.uiCustomizations.items} counters={counters} history={history} />
         <SettingsTabs selected={section} onSelect={setSection} tabs={[{ id: 'customize', label: 'Customize' }, { id: 'super', label: 'Tally Super' }, { id: 'backup', label: 'Backup & transfer' }]} />
        {section === 'backup' ? <div className="settings-section"><p className="utility-intro">Choose exactly which part of Tally to transfer. Importing replaces only the selected data on this device.</p><div className="backup-groups">{[['counters', 'Counters', 'Counter values, goals, limits, and colors'], ['super', 'Tally Super', 'UI customizations and app customization settings'], ['all', 'All Tally data', 'Counters, scripts, Super data, and customization settings']].map(([scope, title, description]) => <div className="backup-group" key={scope}><div><b>{title}</b><small>{description}</small></div><div><button onClick={() => scope === 'counters' ? setCounterTransferAction('export') : exportData(scope)}><Download /> Export</button>{scope === 'counters' ? <><button onClick={() => setCounterTransferAction('import')}><Upload /> Import</button><input ref={counterImportRef} type="file" hidden accept="application/json,.json" onChange={(event) => importData(event, scope)} /></> : <label><Upload /> Import<input type="file" hidden accept="application/json,.json" onChange={(event) => importData(event, scope)} /></label>}</div></div>)}</div>{status && <div className="utility-status">{status}</div>}<ImportPreview pendingImport={pendingImport} onCancel={() => setPendingImport(null)} onOptionChange={(key, checked) => setPendingImport((current) => current && ({ ...current, options: { ...current.options, [key]: checked } }))} onConfirm={confirmImport} /></div> : section === 'super' ? <SuperSettings value={superSettings.uiCustomizations} onChange={(uiCustomizations) => onSuperSettings((current) => ({ ...current, uiCustomizations }))} onStart={onStartSuperEditor} /> : <div className="settings-section customize-settings"><SettingChoice label="Card spacing" description="Choose how much room each counter uses." value={preferences.density} options={[['compact', 'Compact'], ['comfortable', 'Comfortable'], ['spacious', 'Spacious']]} onChange={(value) => preference('density', value)} /><SettingChoice label="Grid columns" description="Control the dashboard layout on larger screens." value={preferences.columns} options={[['auto', 'Automatic'], ['2', 'Two'], ['3', 'Three'], ['4', 'Four']]} onChange={(value) => preference('columns', value)} /><SettingChoice label="Number size" description="Adjust the main count to suit your layout." value={preferences.numberSize} options={[['small', 'Small'], ['standard', 'Standard'], ['large', 'Large']]} onChange={(value) => preference('numberSize', value)} /><SettingToggle label="Counter details" description="Show minimum and maximum labels on cards." checked={preferences.showBounds} onChange={(checked) => preference('showBounds', checked)} /><SettingToggle label="Animations" description="Animate cards and progress changes." checked={preferences.animations} onChange={(checked) => preference('animations', checked)} /><SettingToggle label="Trash" description="Keep deleted counters for five days before removing them permanently." checked={preferences.trashEnabled} onChange={(checked) => preference('trashEnabled', checked)} /><SettingToggle label="Save Trash to cloud" description="Sync deleted counters between signed-in devices." checked={preferences.syncTrash} onChange={(checked) => preference('syncTrash', checked)} /></div>}
    </FocusDialog>
    {counterTransferAction && (
      <FocusDialog
        title={counterTransferAction === 'export' ? 'Select counters to export' : 'Include linked data'}
        onClose={() => setCounterTransferAction('')}
        className="backup-option-modal"
      >
        <h2>{counterTransferAction === 'export' ? 'Select counters to export' : 'Include linked data?'}</h2>
        {counterTransferAction === 'export' && (
          <fieldset className="backup-counter-selection">
            <legend>Active counters</legend>
            {counters.length === 0 ? <p>No active counters are available.</p> : counters.map((counter) => {
              const id = String(counter.id);
              return (
                <label key={id}>
                  <input
                    type="checkbox"
                    checked={selectedCounterIds.has(id)}
                    onChange={(event) => {
                      const checked = event.target.checked;
                      setSelectedCounterIds((current) => {
                        const next = new Set(current);
                        if (checked) next.add(id);
                        else next.delete(id);
                        return next;
                      });
                    }}
                  />
                  {counter.name}
                </label>
              );
            })}
          </fieldset>
        )}
        <SettingToggle label="Include per-counter customizations" checked={includeCounterCustomizations} onChange={setIncludeCounterCustomizations} />
        <SettingToggle label="Include scripts" checked={includeScripts} onChange={setIncludeScripts} />
        <div className="modal-footer">
          <button className="cancel" onClick={() => setCounterTransferAction('')}>Cancel</button>
          <button
            className="save"
            disabled={counterTransferAction === 'export' && selectedCounterIds.size === 0}
            onClick={() => {
              if (counterTransferAction === 'export') {
                exportData('counters');
                setCounterTransferAction('');
              } else {
                counterImportRef.current?.click();
              }
            }}
          >
            {counterTransferAction === 'export' ? 'Export counters' : 'Choose file'}
          </button>
        </div>
      </FocusDialog>
    )}
  </>;
}
