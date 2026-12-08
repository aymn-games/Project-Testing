/**
 * حقيقية ولا ذكاء؟ — بنك الأسئلة (من بنك الفريق: games/real-or-ai/admin-bank.html)
 * الصور WebP مضغوطة 600×600 بمجلد images/. عدد الأسئلة: 46
 * labels: وش كل صورة فعلاً (real/ai) — تظهر عند كشف الإجابة.
 */
(function () {
    'use strict';
    window.ROA_QUESTIONS = [
      {
        "text": "أي صورة حقيقية؟",
        "answer": "B",
        "labels": {
          "A": "ai",
          "B": "real"
        },
        "a": "images/q001-a.webp",
        "b": "images/q001-b.webp"
      },
      {
        "text": "وين الصورة المزيّفة؟",
        "answer": "A",
        "labels": {
          "A": "ai",
          "B": "real"
        },
        "a": "images/q002-a.webp",
        "b": "images/q002-b.webp"
      },
      {
        "text": "أي صورة حقيقية؟",
        "answer": "A",
        "labels": {
          "A": "real",
          "B": "ai"
        },
        "a": "images/q003-a.webp",
        "b": "images/q003-b.webp"
      },
      {
        "text": "وين الصورة المزيّفة؟",
        "answer": "B",
        "labels": {
          "A": "real",
          "B": "ai"
        },
        "a": "images/q004-a.webp",
        "b": "images/q004-b.webp"
      },
      {
        "text": "أي سيارة حقيقية؟",
        "answer": "A",
        "labels": {
          "A": "real",
          "B": "ai"
        },
        "a": "images/q005-a.webp",
        "b": "images/q005-b.webp"
      },
      {
        "text": "أي صورة سوّاها الذكاء؟",
        "answer": "A",
        "labels": {
          "A": "ai",
          "B": "real"
        },
        "a": "images/q006-a.webp",
        "b": "images/q006-b.webp"
      },
      {
        "text": "أي صورة مولّدة بالذكاء الاصطناعي؟",
        "answer": "A",
        "labels": {
          "A": "ai",
          "B": "real"
        },
        "a": "images/q007-a.webp",
        "b": "images/q007-b.webp"
      },
      {
        "text": "أي صورة حقيقية؟",
        "answer": "A",
        "labels": {
          "A": "real",
          "B": "ai"
        },
        "a": "images/q008-a.webp",
        "b": "images/q008-b.webp"
      },
      {
        "text": "أي منظر طبيعي حقيقي؟",
        "answer": "B",
        "labels": {
          "A": "ai",
          "B": "real"
        },
        "a": "images/q009-a.webp",
        "b": "images/q009-b.webp"
      },
      {
        "text": "أي صورة حقيقية؟",
        "answer": "A",
        "labels": {
          "A": "real",
          "B": "ai"
        },
        "a": "images/q010-a.webp",
        "b": "images/q010-b.webp"
      },
      {
        "text": "أي صورة سوّاها الذكاء؟",
        "answer": "B",
        "labels": {
          "A": "real",
          "B": "ai"
        },
        "a": "images/q011-a.webp",
        "b": "images/q011-b.webp"
      },
      {
        "text": "أي صورة حقيقية؟",
        "answer": "A",
        "labels": {
          "A": "real",
          "B": "ai"
        },
        "a": "images/q012-a.webp",
        "b": "images/q012-b.webp"
      },
      {
        "text": "أي صورة حقيقية؟",
        "answer": "B",
        "labels": {
          "A": "ai",
          "B": "real"
        },
        "a": "images/q013-a.webp",
        "b": "images/q013-b.webp"
      },
      {
        "text": "أي صورة سوّاها الذكاء؟",
        "answer": "B",
        "labels": {
          "A": "real",
          "B": "ai"
        },
        "a": "images/q014-a.webp",
        "b": "images/q014-b.webp"
      },
      {
        "text": "أي صورة مولّدة بالذكاء الاصطناعي؟",
        "answer": "B",
        "labels": {
          "A": "real",
          "B": "ai"
        },
        "a": "images/q015-a.webp",
        "b": "images/q015-b.webp"
      },
      {
        "text": "أي أكلة حقيقية؟",
        "answer": "B",
        "labels": {
          "A": "ai",
          "B": "real"
        },
        "a": "images/q016-a.webp",
        "b": "images/q016-b.webp"
      },
      {
        "text": "أي صورة سوّاها الذكاء؟",
        "answer": "B",
        "labels": {
          "A": "real",
          "B": "ai"
        },
        "a": "images/q017-a.webp",
        "b": "images/q017-b.webp"
      },
      {
        "text": "أي مكان موجود فعلاً؟",
        "answer": "A",
        "labels": {
          "A": "real",
          "B": "ai"
        },
        "a": "images/q018-a.webp",
        "b": "images/q018-b.webp"
      },
      {
        "text": "أي منظر طبيعي حقيقي؟",
        "answer": "B",
        "labels": {
          "A": "ai",
          "B": "real"
        },
        "a": "images/q019-a.webp",
        "b": "images/q019-b.webp"
      },
      {
        "text": "أي سيارة حقيقية؟",
        "answer": "B",
        "labels": {
          "A": "ai",
          "B": "real"
        },
        "a": "images/q020-a.webp",
        "b": "images/q020-b.webp"
      },
      {
        "text": "أي سيارة حقيقية؟",
        "answer": "A",
        "labels": {
          "A": "real",
          "B": "ai"
        },
        "a": "images/q021-a.webp",
        "b": "images/q021-b.webp"
      },
      {
        "text": "أي صورة سوّاها الذكاء؟",
        "answer": "B",
        "labels": {
          "A": "real",
          "B": "ai"
        },
        "a": "images/q022-a.webp",
        "b": "images/q022-b.webp"
      },
      {
        "text": "أي لوحة رسمها إنسان؟",
        "answer": "B",
        "labels": {
          "A": "ai",
          "B": "real"
        },
        "a": "images/q023-a.webp",
        "b": "images/q023-b.webp"
      },
      {
        "text": "أي مكان موجود فعلاً؟",
        "answer": "B",
        "labels": {
          "A": "ai",
          "B": "real"
        },
        "a": "images/q024-a.webp",
        "b": "images/q024-b.webp"
      },
      {
        "text": "أي مكان موجود فعلاً؟",
        "answer": "A",
        "labels": {
          "A": "real",
          "B": "ai"
        },
        "a": "images/q025-a.webp",
        "b": "images/q025-b.webp"
      },
      {
        "text": "أي لوحة رسمها إنسان؟",
        "answer": "A",
        "labels": {
          "A": "real",
          "B": "ai"
        },
        "a": "images/q026-a.webp",
        "b": "images/q026-b.webp"
      },
      {
        "text": "أي حيوان حقيقي؟",
        "answer": "B",
        "labels": {
          "A": "ai",
          "B": "real"
        },
        "a": "images/q027-a.webp",
        "b": "images/q027-b.webp"
      },
      {
        "text": "أي حيوان حقيقي؟",
        "answer": "A",
        "labels": {
          "A": "real",
          "B": "ai"
        },
        "a": "images/q028-a.webp",
        "b": "images/q028-b.webp"
      },
      {
        "text": "أي منظر طبيعي حقيقي؟",
        "answer": "A",
        "labels": {
          "A": "real",
          "B": "ai"
        },
        "a": "images/q029-a.webp",
        "b": "images/q029-b.webp"
      },
      {
        "text": "أي مكان موجود فعلاً؟",
        "answer": "A",
        "labels": {
          "A": "real",
          "B": "ai"
        },
        "a": "images/q030-a.webp",
        "b": "images/q030-b.webp"
      },
      {
        "text": "أي صورة سوّاها الذكاء؟ متحف المستقبل في دبي، الإمارات العربية المتحدة",
        "answer": "B",
        "labels": {
          "A": "real",
          "B": "ai"
        },
        "a": "images/q031-a.webp",
        "b": "images/q031-b.webp"
      },
      {
        "text": "أي سيارة حقيقية؟",
        "answer": "B",
        "labels": {
          "A": "ai",
          "B": "real"
        },
        "a": "images/q032-a.webp",
        "b": "images/q032-b.webp"
      },
      {
        "text": "أي سيارة حقيقية؟",
        "answer": "B",
        "labels": {
          "A": "ai",
          "B": "real"
        },
        "a": "images/q033-a.webp",
        "b": "images/q033-b.webp"
      },
      {
        "text": "أي صورة سوّاها الذكاء؟ متحف اللوفر في باريس، فرنسا",
        "answer": "A",
        "labels": {
          "A": "ai",
          "B": "real"
        },
        "a": "images/q034-a.webp",
        "b": "images/q034-b.webp"
      },
      {
        "text": "أي صورة سوّاها الذكاء؟ كاتدرائية ميلانو (Duomo di Milano) في مدينة ميلانو بإيطال",
        "answer": "B",
        "labels": {
          "A": "real",
          "B": "ai"
        },
        "a": "images/q035-a.webp",
        "b": "images/q035-b.webp"
      },
      {
        "text": "أي صورة سوّاها الذكاء؟ مارينا باي ساندز (Marina Bay Sands) في سنغافورة",
        "answer": "B",
        "labels": {
          "A": "real",
          "B": "ai"
        },
        "a": "images/q036-a.webp",
        "b": "images/q036-b.webp"
      },
      {
        "text": "أي لوحة رسمها إنسان؟",
        "answer": "A",
        "labels": {
          "A": "real",
          "B": "ai"
        },
        "a": "images/q037-a.webp",
        "b": "images/q037-b.webp"
      },
      {
        "text": "أي لوحة رسمها إنسان؟",
        "answer": "B",
        "labels": {
          "A": "ai",
          "B": "real"
        },
        "a": "images/q038-a.webp",
        "b": "images/q038-b.webp"
      },
      {
        "text": "أي لوحة رسمها إنسان؟",
        "answer": "A",
        "labels": {
          "A": "real",
          "B": "ai"
        },
        "a": "images/q039-a.webp",
        "b": "images/q039-b.webp"
      },
      {
        "text": "أي لوحة رسمها إنسان؟",
        "answer": "A",
        "labels": {
          "A": "real",
          "B": "ai"
        },
        "a": "images/q040-a.webp",
        "b": "images/q040-b.webp"
      },
      {
        "text": "أي لوحة رسمها إنسان؟",
        "answer": "A",
        "labels": {
          "A": "real",
          "B": "ai"
        },
        "a": "images/q041-a.webp",
        "b": "images/q041-b.webp"
      },
      {
        "text": "أي لوحة رسمها إنسان؟",
        "answer": "A",
        "labels": {
          "A": "real",
          "B": "ai"
        },
        "a": "images/q042-a.webp",
        "b": "images/q042-b.webp"
      },
      {
        "text": "أي منظر طبيعي حقيقي؟",
        "answer": "A",
        "labels": {
          "A": "real",
          "B": "ai"
        },
        "a": "images/q043-a.webp",
        "b": "images/q043-b.webp"
      },
      {
        "text": "أي سيارة حقيقية؟",
        "answer": "A",
        "labels": {
          "A": "real",
          "B": "ai"
        },
        "a": "images/q044-a.webp",
        "b": "images/q044-b.webp"
      },
      {
        "text": "أي سيارة حقيقية؟",
        "answer": "A",
        "labels": {
          "A": "real",
          "B": "ai"
        },
        "a": "images/q045-a.webp",
        "b": "images/q045-b.webp"
      },
      {
        "text": "أي صورة سوّاها الذكاء؟",
        "answer": "B",
        "labels": {
          "A": "real",
          "B": "ai"
        },
        "a": "images/q046-a.webp",
        "b": "images/q046-b.webp"
      }
    ];
}());
