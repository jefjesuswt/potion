import { defineConfig } from 'vitepress'

export default defineConfig({
  lang: 'es-ES',
  title: 'Potion',
  description: 'Manual de Potion: un hub local y una app (escritorio y Android) para trabajar con un equipo de agentes de Claude Code.',
  lastUpdated: false,
  cleanUrls: true,
  head: [
    ['link', { rel: 'icon', type: 'image/png', href: '/potion-icon.png', media: '(prefers-color-scheme: light)' }],
    ['link', { rel: 'icon', type: 'image/png', href: '/potion-icon-dark.png', media: '(prefers-color-scheme: dark)' }],
  ],
  themeConfig: {
    logo: { light: '/potion-icon.png', dark: '/potion-icon-dark.png' },
    nav: [
      { text: 'Inicio', link: '/' },
      { text: 'Guía', link: '/guia/que-es' },
      { text: 'Novedades', link: '/novedades' },
    ],
    sidebar: [
      {
        text: 'Empezar',
        items: [
          { text: 'Qué es Potion', link: '/guia/que-es' },
          { text: 'Instalación y primer arranque', link: '/guia/instalacion' },
          { text: 'Emparejar el móvil', link: '/guia/emparejar' },
        ],
      },
      {
        text: 'Trabajar con agentes',
        items: [
          { text: 'Personas y roles', link: '/guia/personas-y-roles' },
          { text: 'Chat', link: '/guia/chat' },
          { text: 'Panel del agente', link: '/guia/panel-del-agente' },
          { text: 'Tablero', link: '/guia/tablero' },
          { text: 'Memoria y conocimiento', link: '/guia/memoria' },
          { text: 'Rutinas, debates y evals', link: '/guia/rutinas-debates-evals' },
        ],
      },
      {
        text: 'Configuración',
        items: [
          { text: 'Ajustes', link: '/guia/ajustes' },
          { text: 'Notificaciones push', link: '/guia/notificaciones' },
        ],
      },
      {
        text: 'Para quien desarrolla',
        items: [{ text: 'Verificación con agentes', link: '/guia/verificacion' }],
      },
      {
        text: 'Ayuda',
        items: [
          { text: 'Solución de problemas y FAQ', link: '/guia/problemas' },
          { text: 'Versiones y novedades', link: '/novedades' },
        ],
      },
    ],
    socialLinks: [{ icon: 'github', link: 'https://github.com/jefjesuswt/potion' }],
    outline: { level: [2, 3], label: 'En esta página' },
    docFooter: { prev: 'Anterior', next: 'Siguiente' },
    darkModeSwitchLabel: 'Apariencia',
    lightModeSwitchTitle: 'Cambiar a tema claro',
    darkModeSwitchTitle: 'Cambiar a tema oscuro',
    sidebarMenuLabel: 'Menú',
    returnToTopLabel: 'Volver arriba',
    langMenuLabel: 'Idioma',
    notFound: {
      title: 'PÁGINA NO ENCONTRADA',
      quote: 'Esta página no existe o se ha movido.',
      linkText: 'Volver al inicio',
    },
    search: {
      provider: 'local',
      options: {
        translations: {
          button: { buttonText: 'Buscar', buttonAriaLabel: 'Buscar' },
          modal: {
            displayDetails: 'Mostrar detalles',
            resetButtonTitle: 'Borrar búsqueda',
            backButtonTitle: 'Cerrar búsqueda',
            noResultsText: 'No hay resultados para',
            footer: {
              selectText: 'elegir',
              navigateText: 'moverse',
              closeText: 'cerrar',
            },
          },
        },
      },
    },
  },
})
