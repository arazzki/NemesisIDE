import { Search } from 'lucide-react';
import SearchView from './SearchView.jsx';

export default {
  id: 'global-search',
  commands: [
    {
      id: 'search.focus',
      title: 'Cari di Semua File',
      keybinding: 'ctrl+shift+f',
      run: (api) => {
        api.setActiveView('search');
        api.events.emit('search:focus');
      }
    }
  ],
  sidebarViews: [{ id: 'search', title: 'Cari', icon: Search, component: SearchView }]
};
