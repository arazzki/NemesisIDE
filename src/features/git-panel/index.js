import { GitBranch } from 'lucide-react';
import GitView from './GitView.jsx';
import BranchStatus from './BranchStatus.jsx';
import DiffOverlay from './DiffOverlay.jsx';

export default {
  id: 'git-panel',
  commands: [
    {
      id: 'git-panel.focus',
      title: 'Kontrol Sumber: Buka Panel Git',
      keybinding: 'ctrl+shift+g',
      run: (api) => {
        api.setActiveView('git');
        api.events.emit('git-panel:focus');
      }
    }
  ],
  sidebarViews: [{ id: 'git', title: 'Kontrol Sumber', icon: GitBranch, component: GitView }],
  statusItems: [{ id: 'git-panel.branch', align: 'left', priority: 10, component: BranchStatus }],
  overlays: [DiffOverlay]
};
