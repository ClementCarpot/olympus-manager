export const routes = Object.freeze({
  'Tableau de bord':'/', 'Annuaire':'/annuaire', 'Membres':'/membres', 'Défenses de percepteurs':'/defenses', 'Événements':'/evenements',
  'Cotisations':'/cotisations', 'Trésorerie':'/tresorerie',
  'Probabilités de drop':'/outils/probabilites', 'Rentabilité des donjons':'/outils/rentabilite', 'Mon profil':'/profil'
});
export const staffPaths = ['/membres','/cotisations','/tresorerie'];
export function safePath(path, role) {
  if (!Object.values(routes).includes(path)) return '/';
  return role === 'member' && staffPaths.includes(path) ? '/' : path;
}
export function tabFor(path) { return Object.keys(routes).find(key=>routes[key]===path) || 'Tableau de bord'; }
