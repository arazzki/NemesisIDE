import QuickOpen from './QuickOpen.jsx';

export default {
  id: 'quick-open',
  commands: [
    {
      id: 'quick-open.open',
      title: 'Buka File Cepat…',
      keybinding: 'ctrl+p',
      allowInModal: true, // replaces whatever modal is open (it closes itself via api.overlays)
      run: (api) => api.events.emit('quick-open:open')
    }
  ],
  overlays: [QuickOpen]
};
