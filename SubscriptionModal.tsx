import React from "react";
import { Check, Sparkles, X } from "lucide-react";

interface SubscriptionModalProps {
  open: boolean;
  creditsRemaining: number;
  callSecondsLeft: number;
  isPaid: boolean;
  onClose: () => void;
  onActivateMonthlyPlan: () => void;
  onResetDemoQuota: () => void;
}

export const SubscriptionModal: React.FC<SubscriptionModalProps> = ({
  open,
  creditsRemaining,
  callSecondsLeft,
  isPaid,
  onClose,
  onActivateMonthlyPlan,
  onResetDemoQuota,
}) => {
  if (!open) return null;

  const quotaExhausted = creditsRemaining <= 0 || callSecondsLeft <= 0;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/55 px-4 py-6"
      role="dialog"
      aria-modal="true"
      aria-labelledby="subscription-modal-title"
    >
      <div className="w-full max-w-lg rounded-2xl bg-[#FAF8F4] text-[#141D1B] border border-[#141D1B]/15 shadow-xl overflow-hidden">
        <div className="px-6 py-4 bg-[#0F3D34] text-white flex items-center justify-between gap-4">
          <div className="flex items-center gap-2">
            <Sparkles className="w-4 h-4 text-[#E7C678]" />
            <h2
              id="subscription-modal-title"
              className="font-display text-lg font-semibold"
            >
              Ustad Noor Monthly Plan
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close subscription modal"
            className="p-1.5 rounded-lg hover:bg-white/15 text-white/90 transition-colors cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-6 flex flex-col gap-5">
          {quotaExhausted && !isPaid ? (
            <div className="rounded-xl bg-amber-50 border border-amber-300/60 p-4 flex flex-col gap-1">
              <p className="text-sm font-semibold text-[#141D1B]">
                Your Free Demo Call Quota Has Ended
              </p>
              <p className="font-urdu text-[15px] text-[#3E4C49] text-right" dir="rtl">
                آپ کا مفت ڈیمو سیشن مکمل ہو چکا ہے۔ لائیو کلاسز جاری رکھنے کے لیے ماہانہ پلان فعال کریں۔
              </p>
            </div>
          ) : (
            <p className="text-sm text-[#4A5754] leading-relaxed">
              Learn Quran 1-on-1 with Ustad Noor across Basic Qaida, Intermediate
              Tajweed &amp; Translation, and Advance Tafseer with unlimited live
              voice feedback and saved notes.
            </p>
          )}

          <div className="rounded-xl bg-white border border-[#141D1B]/10 p-5 flex flex-col gap-3">
            <div className="flex items-baseline justify-between gap-3">
              <div>
                <h3 className="font-display text-base font-semibold text-[#141D1B]">
                  Monthly Student Membership
                </h3>
                <p className="text-xs text-[#5A6764]">
                  Cancel anytime · Full Urdu &amp; English personal guidance
                </p>
              </div>
              <div className="text-right shrink-0">
                <span className="font-display text-2xl font-semibold text-[#0F3D34]">
                  $19
                </span>
                <span className="text-xs text-[#5A6764]">/month</span>
              </div>
            </div>

            <ul className="flex flex-col gap-2 pt-2 border-t border-[#141D1B]/8 text-xs text-[#141D1B]">
              <li className="flex items-center gap-2">
                <Check className="w-3.5 h-3.5 text-[#0F3D34] shrink-0" />
                <span>Unlimited 1-on-1 live voice &amp; interactive stage calls</span>
              </li>
              <li className="flex items-center gap-2">
                <Check className="w-3.5 h-3.5 text-[#0F3D34] shrink-0" />
                <span>
                  Step-by-step Teach, Listen &amp; Correction across Basic,
                  Intermediate, and Advance
                </span>
              </li>
              <li className="flex items-center gap-2">
                <Check className="w-3.5 h-3.5 text-[#0F3D34] shrink-0" />
                <span>
                  Authentic Surah &amp; Ayah Tilawat with saved Tafseer notes
                </span>
              </li>
            </ul>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-3">
            <button
              type="button"
              onClick={onResetDemoQuota}
              className="px-4 py-2.5 rounded-xl border border-[#141D1B]/15 text-xs font-medium text-[#4A5754] hover:text-[#141D1B] hover:bg-white transition-colors cursor-pointer"
            >
              Reset Free Demo Trial
            </button>

            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={onClose}
                className="px-4 py-2.5 rounded-xl text-xs font-medium text-[#5A6764] hover:text-[#141D1B] transition-colors cursor-pointer"
              >
                Maybe Later
              </button>
              <button
                type="button"
                onClick={onActivateMonthlyPlan}
                className="px-5 py-2.5 rounded-xl bg-[#0F3D34] hover:bg-[#0B2E27] text-white text-xs font-semibold transition-colors cursor-pointer"
              >
                {isPaid ? "Plan Active" : "Activate Monthly Plan"}
              </button>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
