import unittest,copy
import desk
class TestDesk(unittest.TestCase):
 def test_future_isolation(self):
    bars={'A':[dict(open=100,high=104,low=95,close=101+i%3,volume=1000) for i in range(80)]}
    def predict():
        return desk.rank(bars,{'A':desk.features(bars['A'])},49)
    a=predict()
    bars['A'][50].update(high=201,close=200)
    self.assertEqual(predict(),a)
 def test_costs_and_stop_first(self):
    bar=dict(day='2026-12-22',open=100,high=120,low=85,close=115)
    t=desk.simulate(bar,2,10000,0)
    self.assertEqual(t['reason'],'stop')
    self.assertTrue(-100<=t['net']<0 and t['fees']>0)
    self.assertIsNone(desk.simulate(bar,2,10000,-1000))
    self.assertIsNone(desk.simulate(bar,2,10,0))
 def test_stats(self):
    s=desk.summary([dict(net=n,fees=1) for n in [10,-20,-10,5]])
    self.assertEqual((s['net'],s['lossStreak'],s['drawdown']),(-15,2,30))
 def test_review(self):
    am={'day':'2026-12-24','session':'2026-12-23','ranked':[dict(symbol=s,watch=True,close=100) for s in 'AB']}
    pm={'day':'2026-12-24','session':'2026-12-24','ranked':[dict(symbol='A',close=98)]}
    self.assertEqual([x['change'] for x in desk.review(am,pm)],[-2,None])
    with self.assertRaises(ValueError):desk.review(am,am)
 def test_roles(self):
    up,down=desk.debate([1,-2,3,1],dict(tone='Mixed',notes=[]))
    self.assertIn('EMA',up);self.assertIn('Five-session',down)
if __name__=='__main__':unittest.main()
