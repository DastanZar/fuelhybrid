// Seed foods: per-100g values. Sources: user's audited protocol (fitness/TOMORROW_PLAN.md,
// FINAL_DIET_PROTOCOL.md) + standard USDA-style reference values for common items.
// null = unknown (shown as "—", never as 0). Dry foods are per 100g DRY unless name says cooked.
// User-editable in-app via Custom foods; treat seeds as estimates, check labels.
window.SEED_FOODS = [
  {name:'Moong dal (dry)', qty:100, unit:'g dry', per100:{kcal:347,p:24,c:62.6,sug:6.6,f:1.2,fib:16.3,na:6,k:1250,ca:132,fe:6.7,mg:189,fol:625,b12:null,d:null,vitc:null}},
  {name:'Toor/arhar dal (dry)', qty:100, unit:'g dry', per100:{kcal:343,p:22,c:62,sug:null,f:1.7,fib:9,na:17,k:null,ca:130,fe:5.2,mg:null,fol:458,b12:null,d:null,vitc:null}},
  {name:'Masoor dal (dry)', qty:100, unit:'g dry', per100:{kcal:352,p:25.8,c:63.4,f:1.1,fib:10.7,na:6,k:812,ca:56,fe:7.6,mg:107,fol:479,b12:null,d:null,vitc:null}},
  {name:'Soya chunks (dry)', qty:40, unit:'g dry', per100:{kcal:335,p:52,c:34,sug:null,f:1,fib:13,na:20,k:1720,ca:348,fe:15.7,mg:280,fol:300,b12:null,d:null,vitc:null}},
  {name:'Rajma (dry)', qty:100, unit:'g dry', per100:{kcal:333,p:23.6,c:61,sug:2.1,f:0.5,fib:15,na:12,k:1399,ca:135,fe:5.7,mg:142,fol:394,b12:null,d:null,vitc:null}},
  {name:'Roasted chana (dry)', qty:20, unit:'g', per100:{kcal:364,p:20.5,c:58,sug:null,f:5.4,fib:11,na:24,k:718,ca:105,fe:4.3,mg:null,fol:282,b12:null,d:null,vitc:null}},
  {name:'Paneer, low-fat', qty:100, unit:'g', per100:{kcal:160,p:18,c:3.6,sug:3,f:8.5,fib:0,na:120,k:120,ca:480,fe:0.5,mg:26,fol:16,b12:0.7,d:null,vitc:null}},
  {name:'Hung curd', qty:100, unit:'g', per100:{kcal:95,p:6.5,c:4.5,sug:4.5,f:5,fib:0,na:80,k:220,ca:210,fe:0.1,mg:20,fol:8,b12:0.6,d:null,vitc:null}},
  {name:'Curd / dahi (plain)', qty:100, unit:'g', per100:{kcal:62,p:3.3,c:4.7,sug:4.7,f:3.3,fib:0,na:46,k:155,ca:110,fe:0.1,mg:11,fol:10,b12:0.4,d:null,vitc:null}},
  {name:'Toned milk', qty:200, unit:'ml', per100:{kcal:61,p:3.2,c:4.8,sug:4.8,f:3,fib:0,na:43,k:150,ca:105,fe:0.03,mg:10,fol:5,b12:0.4,d:0.9,vitc:null}},
  {name:'Egg, whole (1 egg ≈ 50g)', qty:50, unit:'egg', per100:{kcal:143,p:12.6,c:0.7,sug:0.4,f:9.5,fib:0,na:142,k:138,ca:56,fe:1.8,mg:12,fol:47,b12:0.9,d:2.2,vitc:null}},
  {name:'Egg white', qty:33, unit:'white', per100:{kcal:52,p:11,c:0.7,sug:0.7,f:0.2,fib:0,na:166,k:163,ca:7,fe:0.08,mg:11,fol:4,b12:0.1,d:null,vitc:null}},
  {name:'Phulka (1 pc ≈ 40g atta+besan)', qty:40, unit:'pc', per100:{kcal:335,p:11,c:62,sug:null,f:3,fib:7,na:8,k:360,ca:34,fe:2.8,mg:95,fol:80,b12:null,d:null,vitc:null}},
  {name:'Atta (whole wheat flour)', qty:100, unit:'g', per100:{kcal:340,p:12,c:68,sug:null,f:2.5,fib:11,na:5,k:363,ca:34,fe:3.9,mg:138,fol:43,b12:null,d:null,vitc:null}},
  {name:'Besan (gram flour)', qty:100, unit:'g', per100:{kcal:387,p:22,c:57,sug:null,f:6.7,fib:10.6,na:64,k:846,ca:45,fe:4.9,mg:166,fol:437,b12:null,d:null,vitc:null}},
  {name:'Rice, cooked', qty:100, unit:'g cooked', per100:{kcal:130,p:2.7,c:28,sug:0.1,f:0.3,fib:0.4,na:5,k:35,ca:10,fe:0.2,mg:12,fol:58,b12:null,d:null,vitc:null}},
  {name:'Flaxseed, ground', qty:10, unit:'g', per100:{kcal:534,p:18.3,c:28.9,sug:1.5,f:42.2,fib:27.3,na:30,k:813,ca:255,fe:5.7,mg:392,fol:87,b12:null,d:null,vitc:1.3}},
  {name:'Banana', qty:100, unit:'g (≈1 pc)', per100:{kcal:89,p:1.1,c:22.8,sug:12.2,f:0.3,fib:2.6,na:1,k:358,ca:5,fe:0.26,mg:27,fol:20,b12:null,d:null,vitc:8.7}},
  {name:'Guava', qty:100, unit:'g', per100:{kcal:68,p:2.6,c:14.3,sug:8.9,f:1,fib:5.4,na:2,k:417,ca:18,fe:0.26,mg:22,fol:49,b12:null,d:null,vitc:228}},
  {name:'Mixed vegetables, cooked in 5g oil/200g (est.)', qty:200, unit:'g', per100:{kcal:55,p:2,c:9,sug:4,f:0.8,fib:2.5,na:40,k:300,ca:40,fe:0.9,mg:25,fol:60,b12:null,d:null,vitc:20}},
  {name:'Cooking oil', qty:5, unit:'g (weighed!)', per100:{kcal:900,p:0,c:0,sug:0,f:100,fib:0,na:0,k:null,ca:null,fe:null,mg:null,fol:null,b12:null,d:null,vitc:null}},
  {name:'Whey powder (1 scoop ≈ 30g)', qty:30, unit:'scoop', per100:{kcal:400,p:80,c:8,sug:5,f:7,fib:null,na:300,k:400,ca:300,fe:null,mg:null,fol:null,b12:1.5,d:null,vitc:null}},
  {name:'Peanut butter', qty:20, unit:'g', per100:{kcal:588,p:25,c:20,sug:9,f:50,fib:6,na:400,k:650,ca:45,fe:2.1,mg:180,fol:75,b12:null,d:null,vitc:null}},
  {name:'Oats (dry)', qty:40, unit:'g dry', per100:{kcal:389,p:16.9,c:66.3,sug:0.7,f:6.9,fib:10.1,na:2,k:429,ca:54,fe:4.7,mg:177,fol:56,b12:null,d:null,vitc:0}},
  {name:'Almonds', qty:20, unit:'g', per100:{kcal:579,p:21.2,c:21.6,sug:4.4,f:49.9,fib:12.5,na:1,k:733,ca:269,fe:3.7,mg:270,fol:50,b12:null,d:null,vitc:null}},
  {name:'Peanuts (raw)', qty:20, unit:'g', per100:{kcal:567,p:25.8,c:16.1,sug:4.7,f:49.2,fib:8.5,na:18,k:705,ca:92,fe:4.6,mg:168,fol:240,b12:null,d:null,vitc:null}},
  {name:'Poha / aval (dry, est.)', qty:40, unit:'g dry', per100:{kcal:350,p:6.5,c:77,sug:null,f:1,fib:2.5,na:8,k:120,ca:20,fe:1.5,mg:null,fol:null,b12:null,d:null,vitc:null}},
];
// Clean stray keys (sib typo guard) at load in app.js is unnecessary; values above are the contract.
