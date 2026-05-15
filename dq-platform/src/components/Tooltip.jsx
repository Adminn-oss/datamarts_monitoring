import { useState } from 'react'
export default function Tooltip({ children, text }) {
 const [show, setShow] = useState(false)
 return (
<span
     className="relative inline-flex items-center gap-1 cursor-help"
     onMouseEnter={() => setShow(true)}
     onMouseLeave={() => setShow(false)}
>
     {children}
<span className="text-slate-300 text-xs">ⓘ</span>
     {show && (
<span className="absolute bottom-full left-0 mb-2 z-50 w-64 bg-slate-800 text-white text-xs rounded-lg px-3 py-2 shadow-xl leading-relaxed font-normal whitespace-normal">
         {text}
<span className="absolute top-full left-4 border-4 border-transparent border-t-slate-800"></span>
</span>
     )}
</span>
 )
}