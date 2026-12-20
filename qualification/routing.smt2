; SPDX-License-Identifier: AGPL-3.0-or-later
; Abstract validated rows. A rank is the exact total/accepted ratio.
; Global validity includes profile, evidence revision, age and sample size.
(declare-datatypes () ((Row (make (id Int) (rank Real) (latency Int)
    (allowed Bool) (fits Bool) (quality Bool) (paired Bool)))))
(declare-const valid Bool)
(declare-const base Row)
(declare-const a Row)
(declare-const b Row)
(declare-const c Row)
(declare-const threshold Real)
(assert (distinct (id base) (id a) (id b) (id c)))
(assert (and (> threshold 0) (<= threshold 1)))
(assert (and (>= (rank base) 0) (>= (rank a) 0) (>= (rank b) 0) (>= (rank c) 0)))
(define-fun eligible ((x Row)) Bool (and valid (allowed x) (fits x) (quality x)))
(define-fun qualifies ((x Row)) Bool
    (and (eligible x) (paired x) (> (rank base) 0)
         (<= (rank x) (* (rank base) (- 1 threshold)))))
(define-fun before ((x Row) (y Row)) Bool
    (or (< (rank x) (rank y))
        (and (= (rank x) (rank y))
            (or (< (latency x) (latency y))
                (and (= (latency x) (latency y)) (< (id x) (id y)))))))
; Base is the empty accumulator. Invalid baseline means refusal before folding.
(define-fun insert ((acc Row) (x Row)) Row
    (ite (and (qualifies x) (or (= acc base) (before x acc))) x acc))
(define-fun safe ((x Row)) Bool (or (= x base) (qualifies x)))
; Initiation and preservation for arbitrary finite cohorts.
(push)
(assert (or (not (safe base)) (and (safe a) (not (safe (insert a b))))
            (not (safe (insert base b)))))
(check-sat)
(pop)
; Any returned row meets disclosure, resource and evidence requirements.
(push)
(assert (eligible base))
(assert (safe a))
(assert (or (not (allowed a)) (not (fits a)) (not (quality a)) (not valid)
            (not (paired a)) (> (rank a) (* (rank base) (- 1 threshold)))
            (>= (rank a) (rank base))))
(check-sat)
(pop)
; Baseline return uses the same eligibility gate as recommendation.
(push)
(define-fun result () Row (insert (insert base a) b))
(assert (eligible base))
(assert (not (eligible result)))
(check-sat)
(pop)
; Adjacent swaps commute for both empty and nonempty accumulators.
; Every permutation decomposes into adjacent swaps.
(push)
(assert (or (distinct (insert (insert base a) b) (insert (insert base b) a))
            (distinct (insert (insert c a) b) (insert (insert c b) a))))
(check-sat)
(pop)
; A qualifying row beats an empty accumulator and cannot lose to a worse row.
(push)
(assert (qualifies a))
(assert (or (distinct (insert base a) a)
            (and (before a b) (distinct (insert b a) a))))
(check-sat)
(pop)
