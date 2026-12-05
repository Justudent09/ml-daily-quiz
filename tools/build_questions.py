# -*- coding: utf-8 -*-
"""Собирает ../questions.json из questions_src_*.py и topics_source.json.
Запуск:  python3 tools/build_questions.py
Порядок вариантов ответа перемешивается детерминированно (по номеру вопроса),
так что при пересборке правильные ответы не «прыгают»."""
import json, random, os, sys
here = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, here)
import questions_src_1, questions_src_2, questions_src_3

SHORT = {
1:"Задачи машинного обучения",2:"Математика в ML",3:"Оптимизация и градиентный спуск",4:"Линейная регрессия",
5:"Метрические алгоритмы, kNN",6:"Линейные классификаторы",7:"SVM",8:"Нелинейная регрессия, GLM, MLE",
9:"Полносвязные нейросети",10:"Логические алгоритмы",11:"Решающие списки",12:"Решающие деревья",
13:"Метрики качества",14:"Кросс-валидация",15:"Отбор признаков",16:"Гиперпараметры",
17:"Композиции алгоритмов",18:"AdaBoost",19:"AnyBoost",20:"Голосование",21:"Градиентный бустинг",
22:"Бэггинг, RSM, OOB",23:"Random Forest",24:"Стекинг",25:"Задачи NLP",26:"Подготовка текста",
27:"Векторные представления",28:"Эмбеддинги, word2vec",29:"Языковые модели"}
ICON = {1:"🎯",2:"📐",3:"📉",4:"📈",5:"📍",6:"✂️",7:"🧲",8:"🔮",9:"🧠",10:"🧩",11:"📋",12:"🌳",13:"📏",14:"🔁",15:"🔎",16:"🎛️",
17:"🧱",18:"🚀",19:"⚡",20:"🗳️",21:"🌄",22:"🎒",23:"🌲",24:"🥞",25:"💬",26:"🧹",27:"🔢",28:"🧭",29:"📝"}
PARTS = {1:"Первая часть",2:"Вторая часть",3:"Третья часть"}

src = json.load(open(os.path.join(here, "topics_source.json"), encoding="utf-8"))
Q = {}
for m in (questions_src_1, questions_src_2, questions_src_3):
    for k, v in m.Q.items():
        assert k not in Q; Q[k] = v

topics = []
for t in src:
    topics.append({"id": t["id"], "part": t["part"], "title": SHORT[t["id"]], "icon": ICON[t["id"]], "exam": t["exam"]})
assert set(Q) == {t["id"] for t in topics}, (set(Q) ^ {t["id"] for t in topics})

questions, n = [], 0
for tid in sorted(Q):
    for (q, ok, wrong, expl) in Q[tid]:
        n += 1
        assert len(wrong) == 3, q
        opts = [ok] + list(wrong)
        assert len(set(opts)) == 4, q
        rng = random.Random(n * 7919 + tid)
        rng.shuffle(opts)
        questions.append({"id": "q%03d" % n, "t": tid, "q": q, "o": opts, "a": opts.index(ok), "e": expl})

out = {
  "version": 1,
  "title": "Введение в машинное обучение 2",
  "source": "https://machine-learning-basics-2-aafc80.gitlab.io/0.tests/q.html",
  "note": "Страница-источник содержит список из 29 экзаменационных тем, готовых тестовых вопросов на сайте нет. Вопросы и пояснения составлены по этим темам и материалам курса.",
  "parts": [{"id": k, "title": v} for k, v in PARTS.items()],
  "topics": topics,
  "questions": questions,
}
json.dump(out, open(os.path.join(here, "..", "questions.json"), "w", encoding="utf-8"), ensure_ascii=False, indent=1)
from collections import Counter
print("topics", len(topics), "questions", len(questions), Counter(q["a"] for q in questions))
