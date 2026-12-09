import QuickOpen from './QuickOpen.jsx';

export default {
  id: 'quick-open',
  commands: [
    {
      id: 'quick-open.open',
      title: 'Buka File Cepat…',
      keybinding: 'ctrl+p',
      run: (api) => api.events.emit('quick-open:open')
    }
  ],
  overlays: [QuickOpen]
};
