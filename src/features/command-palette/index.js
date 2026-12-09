import Palette from './Palette.jsx';

export default {
  id: 'command-palette',
  commands: [
    {
      id: 'palette.open',
      title: 'Tampilkan Semua Perintah',
      keybinding: 'ctrl+shift+p',
      allowInModal: true, // replaces whatever modal is open (it closes itself via api.overlays)
      run: (api) => api.events.emit('command-palette:open')
    }
  ],
  overlays: [Palette]
};
