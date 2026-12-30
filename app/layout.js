import './style.css';
export const metadata={
	title:'Olympus Manager',
	icons: {
		icon: '/Olympus.webp',
        	apple: '/Olympus.webp',
	},
};
export default function Layout({children}){return <html lang="fr"><body>{children}</body></html>}
