import type { Metadata, Viewport } from 'next';
import './globals.css';
export const metadata:Metadata={title:'Flour Stock | สต็อกแป้ง',description:'จัดการสต็อกแป้งตามโลเคชั่นและโปร',icons:{icon:'/flour.svg',apple:'/flour.svg'},appleWebApp:{capable:true,title:'Flour Stock'}};
export const viewport:Viewport={width:'device-width',initialScale:1,themeColor:'#183e39'};
export default function RootLayout({children}:{children:React.ReactNode}){return <html lang="th"><body>{children}</body></html>}
