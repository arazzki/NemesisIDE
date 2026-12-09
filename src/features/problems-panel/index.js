import ProblemsStatus from './ProblemsStatus.jsx';
import ProblemsOverlay from './ProblemsOverlay.jsx';

export default {
  id: 'problems-panel',
  commands: [
    {
      id: 'problems.open',
      title: 'Tampilkan Masalah',
      keybinding: 'ctrl+shift+m',
      allowInModal: true, // replaces whatever modal is open (it closes itself via api.overlays)
      run: (api) => api.events.emit('problems:open')
    }
  ],
  statusItems: [{ id: 'problems-panel.counter', align: 'right', priority: 10, component: ProblemsStatus }],
  overlays: [ProblemsOverlay]
};
