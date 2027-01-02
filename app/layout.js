import ThemeToggle from './ThemeToggle';
import './theme-palette.css';
import './theme-controls.css';
import './style.css';
import './membership.css';
import './staff-notifications.css';
export const metadata={
	title:'Olympus Manager',
	icons: {
		icon: '/Olympus.webp',
        	apple: '/Olympus.webp',
	},
};
export default function Layout({children}){return <html lang="fr" data-theme="dark" suppressHydrationWarning><head><script dangerouslySetInnerHTML={{__html:"try{document.documentElement.dataset.theme=localStorage.getItem('olympus-theme')==='light'?'light':'dark'}catch{document.documentElement.dataset.theme='dark'}"}}/></head><body><ThemeToggle guest/>{children}</body></html>}
