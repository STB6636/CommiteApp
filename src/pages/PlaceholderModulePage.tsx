interface PlaceholderModulePageProps {
  title: string;
  description: string;
  icon: string;
}

export function PlaceholderModulePage({
  title,
  description,
  icon,
}: PlaceholderModulePageProps) {
  return (
    <div className="bma-card p-8 sm:p-10 text-center max-w-2xl mx-auto my-6 space-y-4">
      <div className="w-16 h-16 mx-auto rounded-2xl bg-teal-500/15 border border-teal-500/25 flex items-center justify-center text-[#0F766E] dark:text-teal-300">
        <i className={`fa-solid ${icon} text-2xl`} />
      </div>
      <h2 className="text-xl font-extrabold text-slate-800 dark:text-white">{title}</h2>
      <p className="text-sm text-slate-600 dark:text-slate-300 leading-relaxed">{description}</p>
      <div className="inline-flex items-center gap-2 px-4 py-2 rounded-full bg-amber-500/10 border border-amber-500/25 text-xs font-bold text-amber-700 dark:text-amber-300">
        <i className="fa-solid fa-hammer" />
        <span>อยู่ระหว่างออกแบบ Schema และพอร์ตตรรกะจากระบบต้นแบบ</span>
      </div>
    </div>
  );
}
