// The scan plan: which Amazon searches to run, and what each one is for.
// Run `node data/build-queries.mjs` to write data/queries.json.
// Format per line: search | minimum price | trend term (what shoppers search across the year)
import fs from 'node:fs';

const PLAN = {
  'Floor care & air': `
robot vacuum and mop|100|robot vacuum
cordless stick vacuum|70|cordless vacuum
carpet cleaner machine|60|carpet cleaner
steam mop|50|steam mop
handheld steam cleaner|35|steam cleaner
wet dry vacuum mop|100|wet dry vacuum
air purifier large room|60|air purifier
humidifier large room|40|humidifier
dehumidifier|90|dehumidifier
space heater|40|space heater
tower fan|45|tower fan
portable air conditioner|180|portable air conditioner
window air conditioner|130|window air conditioner
evaporative air cooler|60|air cooler
electric spin scrubber|30|electric spin scrubber
window vacuum cleaner robot|60|window cleaning robot`,
  'Bedroom': `
memory foam mattress queen|150|mattress
mattress topper queen|50|mattress topper
bed frame with storage|100|bed frame
adjustable bed base|200|adjustable bed
weighted blanket|35|weighted blanket
heated blanket|40|heated blanket
queen comforter set|45|comforter set
cooling sheets queen|40|cooling sheets
cooling pillow|35|cooling pillow
pregnancy pillow|35|pregnancy pillow
wedge pillow|35|wedge pillow
bunk bed|150|bunk bed
trundle bed frame|120|trundle bed
nightstand set of 2|60|nightstand
dresser for bedroom|70|dresser
vanity desk with mirror and lights|80|vanity desk
full length mirror|50|full length mirror
sunrise alarm clock|35|sunrise alarm clock`,
  'Living room & entry': `
area rug 8x10 washable|60|washable rug
floor lamp|40|floor lamp
tv stand|80|tv stand
electric fireplace tv stand|150|electric fireplace
lift top coffee table|80|coffee table
recliner chair|150|recliner
sectional couch|250|sectional couch
sleeper sofa futon|150|futon
accent chair|90|accent chair
bean bag chair adult|60|bean bag chair
bookshelf|60|bookshelf
entryway shoe storage bench|50|shoe bench
shoe rack large|35|shoe rack
storage ottoman|40|storage ottoman
room divider|45|room divider
blackout curtains|35|blackout curtains
digital picture frame|50|digital picture frame
artificial tree plant indoor|45|artificial plants
tv wall mount full motion|40|tv wall mount
bar cabinet|80|bar cabinet`,
  'Closet, laundry & bath': `
closet organizer system|60|closet organizer
garment rack heavy duty|40|clothing rack
clothes drying rack|35|clothes drying rack
garment steamer|35|clothes steamer
portable washing machine|80|portable washing machine
laundry hamper with wheels sorter|35|laundry hamper
bathroom storage cabinet|45|bathroom cabinet
over the toilet storage|40|over the toilet storage
bidet toilet seat|35|bidet
filtered shower head|30|shower head filter
bathroom vanity with sink|180|bathroom vanity
bath towel set|35|bath towels
walk in shower chair for seniors|40|shower chair
towel warmer|60|towel warmer
linen storage cabinet|70|linen cabinet`,
  'Kitchen appliances': `
air fryer|60|air fryer
toaster oven air fryer combo|90|toaster oven
espresso machine|90|espresso machine
coffee maker with grinder|70|coffee maker
burr coffee grinder|50|coffee grinder
countertop ice maker|80|ice maker
nugget ice maker|180|nugget ice maker
blender for smoothies|50|blender
portable blender|30|portable blender
stand mixer|90|stand mixer
food processor|50|food processor
slow cooker programmable|40|slow cooker
electric pressure cooker|70|pressure cooker
rice cooker|40|rice cooker
electric kettle temperature control|40|electric kettle
vacuum sealer machine|50|vacuum sealer
food dehydrator|50|food dehydrator
bread maker machine|70|bread maker
ice cream maker|60|ice cream maker
electric griddle|45|electric griddle
waffle maker|35|waffle maker
juicer machine|50|juicer
soda maker|60|soda maker
frozen drink slushie machine|80|slushie machine
milk frother|30|milk frother
popcorn machine|50|popcorn machine
mini fridge|90|mini fridge
wine cooler refrigerator|130|wine fridge
chest freezer|150|chest freezer
microwave oven countertop|80|microwave
portable induction cooktop|60|induction cooktop
electric meat grinder|60|meat grinder
electric lunch box|30|electric lunch box`,
  'Kitchen tools & storage': `
ceramic nonstick cookware set|70|cookware set
stainless steel cookware set|90|stainless steel cookware
enameled dutch oven|45|dutch oven
knife set with block|50|knife set
electric knife sharpener|40|knife sharpener
wood cutting board large|35|cutting board
glass food storage containers|30|food storage containers
pantry storage containers airtight|30|pantry organizer
kitchen island cart|90|kitchen island cart
kitchen trash can|50|kitchen trash can
under sink water filter reverse osmosis|130|reverse osmosis system
countertop water filter dispenser|60|water filter
kitchen faucet with pull down sprayer|50|kitchen faucet
pots and pans organizer rack|30|pot rack
bakers rack with power outlet|60|bakers rack
dish drying rack|35|dish drying rack
insulated tumbler with handle|25|tumbler
large insulated water bottle|30|water bottle`,
  'Patio & garden': `
patio furniture set|130|patio furniture
outdoor rug waterproof|40|outdoor rug
patio umbrella|45|patio umbrella
cantilever umbrella|100|cantilever umbrella
smokeless fire pit|60|fire pit
outdoor pizza oven|100|pizza oven
flat top griddle outdoor|100|blackstone griddle
pellet grill smoker|250|pellet grill
portable gas grill|70|portable grill
gazebo for patio|150|gazebo
pop up canopy tent|70|pop up canopy
raised garden bed|45|raised garden bed
greenhouse outdoor|60|greenhouse
expandable garden hose|30|garden hose
hose reel cart|50|hose reel
drip irrigation smart sprinkler timer|35|sprinkler timer
pressure washer electric|90|pressure washer
cordless leaf blower|60|leaf blower
cordless lawn mower|180|lawn mower
string trimmer cordless|60|weed eater
mini chainsaw cordless|40|mini chainsaw
hedge trimmer cordless|50|hedge trimmer
garden cart wagon|60|garden cart
folding wagon cart collapsible|60|folding wagon
outdoor storage deck box|60|deck box
outdoor storage shed|180|storage shed
solar pathway lights outdoor|25|solar lights
outdoor string lights|30|outdoor string lights
hammock with stand|80|hammock
bird feeder with camera|50|bird feeder camera
wind chimes|30|wind chimes
mosquito repeller zapper outdoor|30|bug zapper
patio heater|100|patio heater
outdoor privacy screen|40|privacy screen
artificial grass turf|50|artificial grass
compost bin|40|compost bin
adirondack chair|70|adirondack chair
zero gravity chair|60|zero gravity chair`,
  'Pool, beach & camping': `
above ground pool|80|above ground pool
robotic pool cleaner|180|pool vacuum
inflatable hot tub|250|inflatable hot tub
inflatable paddle board|120|paddle board
inflatable kayak|80|kayak
beach wagon with big wheels|80|beach wagon
beach canopy tent|45|beach tent
camping tent|70|camping tent
camping cot|50|camping cot
sleeping bag|35|sleeping bag
camping chair|45|camping chair
hard cooler|70|cooler
electric portable car refrigerator|120|car fridge
portable power station|130|portable power station
solar panel kit portable|80|solar panels
camping stove|45|camping stove
pickleball paddles set|40|pickleball paddles
basketball hoop|90|basketball hoop
golf rangefinder|70|golf rangefinder
golf push cart|90|golf push cart
fishing rod and reel combo|50|fishing rod
electric bike adult|350|electric bike
electric scooter adult|200|electric scooter`,
  'Car & garage': `
car vacuum cordless|35|car vacuum
portable jump starter|50|jump starter
portable tire inflator|35|tire inflator
dash cam front and rear|50|dash cam
car seat covers full set|45|car seat covers
floor mats car all weather|60|car floor mats
roof cargo bag carrier|50|roof rack
wireless carplay screen|60|carplay screen
hitch bike rack|80|bike rack
ev charger level 2|140|ev charger
foam cannon car wash kit|35|car detailing kit
obd2 scanner|40|obd2 scanner
car battery charger maintainer|40|battery charger
floor jack|90|floor jack
garage shelving heavy duty|70|garage shelves
overhead garage storage rack|80|garage storage
garage door opener|130|garage door opener
retractable extension cord reel|50|extension cord reel`,
  'Tools & home repair': `
cordless drill set|50|cordless drill
cordless impact wrench|70|impact wrench
mechanics tool set|60|tool set
rolling tool chest|90|tool chest
wet dry shop vac|60|shop vac
portable air compressor|80|air compressor
telescoping ladder|80|ladder
folding workbench|60|workbench
rechargeable work light|35|work light
laser level|45|laser level
brad nailer cordless|70|nail gun
orbital sander|45|orbital sander
pressure paint sprayer|60|paint sprayer
rotary tool kit|45|rotary tool
home safe fireproof|60|home safe
label maker machine|35|label maker
smart thermostat|60|smart thermostat
smart door lock|60|smart lock
video doorbell|50|video doorbell
outdoor security camera wireless|60|security camera
solar security lights outdoor motion|30|motion sensor lights
under cabinet lighting|30|under cabinet lighting
ceiling fan with light|80|ceiling fan
chandelier dining room|80|chandelier
peel and stick wallpaper|30|peel and stick wallpaper`,
  'Office & work': `
ergonomic office chair|100|office chair
standing desk|100|standing desk
computer desk with drawers|80|computer desk
l shaped desk|100|l shaped desk
under desk treadmill walking pad|120|walking pad
gaming chair|100|gaming chair
dual monitor arm|40|monitor arm
portable monitor|70|portable monitor
paper shredder|50|paper shredder
file cabinet|60|filing cabinet
thermal label printer|60|label printer
office chair mat|45|chair mat
desk lamp with clamp|35|desk lamp
seat cushion|30|seat cushion
webcam for streaming|40|webcam
mechanical keyboard|50|mechanical keyboard
wireless ergonomic mouse|40|ergonomic mouse
whiteboard large|50|whiteboard`,
  'Electronics': `
mini projector|60|mini projector
soundbar for tv|70|soundbar
bluetooth speaker portable|50|bluetooth speaker
noise cancelling headphones|60|noise cancelling headphones
wireless earbuds|40|wireless earbuds
karaoke machine|60|karaoke machine
record player|60|record player
drone with camera|70|drone
instant camera|60|instant camera
digital camera|60|digital camera
photo printer portable|60|photo printer
3d printer|150|3d printer
mesh wifi system|90|mesh wifi
tablet for kids|70|kids tablet
smart watch fitness tracker|45|fitness tracker
metal detector|60|metal detector
power bank portable charger|40|power bank
tripod for phone ring light|35|ring light
sewing machine|90|sewing machine
heat press machine|80|heat press
telescope|80|telescope`,
  'Fitness & recovery': `
treadmill with incline|200|treadmill
exercise bike|150|exercise bike
rowing machine|150|rowing machine
adjustable dumbbells|80|adjustable dumbbells
weight bench|70|weight bench
vibration plate|80|vibration plate
weighted vest|40|weighted vest
pull up bar station power tower|80|pull up bar
yoga mat thick|35|yoga mat
massage gun|40|massage gun
foot massager machine|60|foot massager
neck and shoulder massager|40|neck massager
massage chair recliner|250|massage chair
compression boots leg massager|60|leg massager
red light therapy|60|red light therapy
infrared sauna blanket portable sauna|100|portable sauna
cold plunge tub|70|cold plunge
inversion table|100|inversion table
smart scale body fat|30|smart scale
blood pressure monitor|35|blood pressure monitor
acupressure mat|25|acupressure mat
mini trampoline rebounder|70|mini trampoline`,
  'Beauty & personal care': `
hair dryer ionic|50|hair dryer
hair dryer brush blowout|35|hair dryer brush
hair straightener|45|hair straightener
curling iron automatic|40|curling iron
water flosser|40|water flosser
electric toothbrush|45|electric toothbrush
electric shaver for men|50|electric shaver
hair clippers for men|40|hair clippers
ipl laser hair removal|60|ipl hair removal
led face mask|60|led face mask
facial steamer|35|facial steamer
lighted makeup mirror|40|makeup mirror
manicure pedicure kit nail drill|30|nail drill
perfume women gift set|40|perfume
at home teeth whitening kit|30|teeth whitening`,
  'Baby & kids': `
baby monitor with camera|60|baby monitor
lightweight stroller|90|stroller
jogging stroller|150|jogging stroller
convertible car seat|100|convertible car seat
booster car seat|50|booster seat
high chair|60|high chair
baby swing|70|baby swing
bassinet bedside sleeper|70|bassinet
portable crib playard|60|pack n play
diaper bag backpack|35|diaper bag
baby gate extra wide|45|baby gate
convertible crib|140|baby crib
toddler bed|60|toddler bed
baby bottle warmer washer sterilizer|50|bottle warmer
wearable breast pump|50|breast pump
baby playpen|50|baby playpen
toddler tower kitchen step stool|60|toddler tower
toddler climbing toys indoor|60|pikler triangle
kids play couch|90|play couch
ride on toys 12v kids electric car|120|ride on car
kids bike|80|kids bike
kids electric scooter|80|kids scooter
trampoline with enclosure|150|trampoline
swing set outdoor|120|swing set
water table kids|40|water table
inflatable bounce house|130|bounce house
play kitchen wooden|60|play kitchen
kids table and chair set|50|kids table and chairs
magnetic tiles|30|magnetic tiles
montessori busy board|25|busy board
kids tent playhouse|30|play tent
toy storage organizer|40|toy storage
walkie talkies kids|25|walkie talkies`,
  'Pets': `
automatic cat litter box|150|automatic litter box
automatic cat feeder|45|automatic cat feeder
cat water fountain|25|cat water fountain
cat tree|50|cat tree
orthopedic dog bed large|40|dog bed
dog crate|45|dog crate
dog playpen|45|dog playpen
pet grooming vacuum kit|60|dog grooming kit
dog grooming clippers|35|dog clippers
dog ramp stairs|40|dog ramp
gps wireless dog fence|80|wireless dog fence
dog training collar|35|dog training collar
dog car seat cover hammock|35|dog car seat
dog stroller|80|dog stroller
pet hair remover air purifier dryer|60|pet dryer
fish tank aquarium kit|60|aquarium
chicken coop|120|chicken coop
rabbit hutch|80|rabbit hutch
litter box enclosure furniture|60|litter box enclosure`,
  'Luggage & bags': `
carry on luggage|50|carry on luggage
luggage sets|90|luggage set
travel backpack women|35|travel backpack
weekender duffel bag|35|duffel bag
compression packing cubes|25|packing cubes`,
};

const queries = [];
for (const [group, lines] of Object.entries(PLAN)) {
  for (const line of lines.trim().split('\n')) {
    const [q, min, trend] = line.split('|');
    queries.push({ q: q.trim(), min: Number(min), trend: trend.trim(), group });
  }
}
fs.writeFileSync(new URL('./queries.json', import.meta.url), JSON.stringify(queries, null, 1) + '\n');
console.log(queries.length, 'searches,', new Set(queries.map((x) => x.trend)).size, 'trend terms');
