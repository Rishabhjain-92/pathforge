import { motion } from "framer-motion";
import { ArrowUpRight } from "lucide-react";

const StatCard = ({ label, value, icon: Icon, color, bg, trend, delay }) => (
  <motion.div
    initial={{ opacity: 0, y: 15 }}
    animate={{ opacity: 1, y: 0 }}
    transition={{ delay }}
    whileHover={{ y: -4, scale: 1.01 }}
    className="group bg-white/50 dark:bg-gray-900/50 backdrop-blur-md border border-white/20 dark:border-gray-800/80 rounded-2xl p-5 shadow-lg shadow-gray-200/5 dark:shadow-none transition-all duration-300 hover:shadow-xl hover:border-orange-500/20"
  >
    <div className="flex items-center justify-between mb-3">
      <span className="text-gray-400 dark:text-gray-500 text-[10px] font-bold uppercase tracking-wider">{label}</span>
      <div className={`${bg} p-2 rounded-xl group-hover:scale-110 transition-transform`}>
        <Icon size={16} className={color} />
      </div>
    </div>
    <div className="flex items-end gap-2">
      <p className="text-gray-900 dark:text-white text-3xl font-extrabold tracking-tight">{value}</p>
      {trend && (
        <span className="flex items-center gap-0.5 text-emerald-500 text-xs font-bold mb-1">
          <ArrowUpRight size={12} /> {trend}
        </span>
      )}
    </div>
  </motion.div>
);

export default StatCard;
