; SPDX-License-Identifier: AGPL-3.0-or-later
; One inference attempt. IDs denote validated strings. Body IDs denote exact bytes
; under the trusted digest/equality assumption. The trusted adapter assigns origin.
(set-logic QF_LIA)
(declare-const scope Int) ; 0 operator, 1 worker, 2 canonical progress
(declare-const origin Int)
(declare-const purpose Int)
(declare-const parent Int) ; 0 terminal status, 1 project
(declare-const label Int)
(declare-const canonical Bool)
(declare-const valid Bool) ; syntax, supported revision and provenance match
(declare-const allowedHost Int)
(declare-const allowedModel Int)
(declare-const approvedBody Int)
(declare-const url Int)
(declare-const model Int)
(declare-const deployment Int)
(declare-const body Int)
(declare-const sentUrl Int)
(declare-const sentDeployment Int)
(declare-const sentBody Int)
(declare-const live Bool)
(declare-const reserved Bool)
(declare-const attempted Bool)
(declare-const authenticUnused Bool)
; A canonical projection is a distinct, explicitly trusted source.
(assert (ite (= origin 2) (= parent 0) (= parent 1)))
(define-fun session ((k Int)) Bool
  (and (= scope k) (= origin k) (= purpose k) (= label 1)))
(define-fun issue () Bool
  (and valid (= url allowedHost) (= model allowedModel) (= deployment model)
    (or (session 0) (session 1)
        (and (= scope 2) (= origin 2) (= purpose 2) (= label 0) canonical (= body approvedBody)))))
; Abstract state: 0 denied, 1 reserved, 2 consumed, 3 dispatched.
(define-fun saved () Int (ite (and issue reserved) 1 0))
(define-fun used () Int (ite (and (= saved 1) authenticUnused (= sentUrl url)
  (= sentDeployment deployment) (= sentBody body)) 2 saved))
(define-fun final () Int (ite (and (= used 2) live attempted) 3 used))
(define-fun sent () Bool (= final 3))
; Positive witnesses for all scopes rule out an always-deny model.
(push)(assert (and sent (= scope 0)))(check-sat)(pop)
(push)(assert (and sent (= scope 1)))(check-sat)(pop)
(push)(assert (and sent (= scope 2)))(check-sat)(pop)
; Authorization soundness against an independent relational specification.
(push)
(assert issue)
(assert (not (and valid (= scope origin) (= scope purpose) (<= 0 scope) (<= scope 2)
  (= url allowedHost) (= model allowedModel) (= deployment allowedModel)
  (ite (= scope 2) (and canonical (= label 0) (= body approvedBody)) (= label 1)))))
(check-sat)(pop)
; No implicit downgrade of derived input.
(push)(assert (and sent (< label parent)))(check-sat)(pop)
; Payload and destination integrity.
(push)(assert (and sent (distinct sentBody body)))(check-sat)(pop)
(push)(assert (and sent (or (distinct sentUrl allowedHost) (distinct sentDeployment allowedModel))))(check-sat)(pop)
; Refusal, stale grant, replay or missing evidence cannot reach dispatch.
(push)(assert (and sent (or (not issue) (not reserved) (not attempted) (not authenticUnused) (not live))))(check-sat)(pop)
