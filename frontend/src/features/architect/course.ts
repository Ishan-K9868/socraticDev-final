import { baseline, type Lesson, type Pools, type Suite, type Work } from './model.ts';

export const levels = ['Foundations', 'Scaling', 'Reliability', 'Advanced'];
const simple = { app: 1, db: 1 };
const fleet = { lb: 1, app: 2, db: 1 };
const batch = { ...fleet, queue: 1, worker: 1 };
function lesson(
    id: string,
    title: string,
    brief: string,
    hint: string,
    takeaway: string,
    work: Partial<Work>,
    starter: Pools,
    example: Pools
): Lesson {
    return { id, title, brief, hint, takeaway, work: { ...baseline, ...work }, starter, example };
}

export const suites: Suite[] = [
    {
        title: 'The first request',
        topic: 'Clients, servers & data',
        primer: 'Opening a page sends a request. Think of a café. The customer asks, the barista does the work, and the recipe book holds information. Clients, an app server and a database play those roles. Arrows point in the direction of the request.',
        steps: [
            'Identify who asks, which code answers and what data has to survive the request.',
            'Start with one unit per role. Connect Clients to the app and end at the required store.',
            'Compare peak load with capacity. If the path works, check the price of spare copies.',
        ],
        math: 'A server can do 100 requests each second. A peak of 60 uses 60% of that capacity. A second database copy costs another 14 credits even when idle.',
        trap: 'A database remembers information. It cannot run your application logic. Keep an app between clients and storage.',
        check: [
            'Which block looks up a profile and decides what to display?',
            'App server',
            'Clients',
            0,
            'The client asks. The app runs the logic and asks storage for the record.',
        ],
        lessons: [
            lesson(
                'hello',
                'Hello, internet',
                'Give a school club its first member directory. A student asks for a profile and the app fetches one record.',
                'Add App server, then Database. Choose Wire route to join all three blocks. Run the test and watch the arrows.',
                'One request visits two services. The response travels back to the student.',
                {},
                {},
                simple
            ),
            lesson(
                'notebook',
                'The missing notebook',
                'A notes app can process requests but forgets every note. Add lasting storage without buying spare capacity.',
                'Notes are structured records. Connect the app to a single Database. Watch its utilization at the peak.',
                'Processing and remembering are different jobs. Keeping them separate lets you size each independently.',
                { traffic: [30, 90, 20], budget: 27 },
                { app: 1 },
                simple
            ),
            lesson(
                'budget',
                'The student budget',
                'The directory has two database copies, but the club cannot afford both. No outages are expected in this test.',
                'Select Database. Compare the capacity of one primary with the cost of its standby. Reduce copies to one.',
                'A standby protects against failure. Removing it saves money while accepting a risk outside this test.',
                { traffic: [25, 75, 15], budget: 27 },
                { app: 1, db: 2 },
                simple
            ),
        ],
    },
    {
        title: 'Storage choices',
        topic: 'Records, objects & indexes',
        primer: 'Choose storage by the question your app must answer. A database looks up structured records. An object store holds whole files by name. A search index finds matching words and ranks results. Each mission models one main operation.',
        steps: [
            'Underline the action in the brief. Are people fetching a record, downloading a whole file or searching text?',
            'Choose a database, an object store or a search index for that operation. Remove any previous destination.',
            'Connect the new destination and check its limit against peak requests.',
        ],
        math: 'One object store handles 200 files per second. A search unit handles 160 queries. A database partition supports 140 record operations.',
        trap: 'More copies of the wrong store cannot provide the missing operation. Remove the old destination before connecting another.',
        check: [
            'Where should the original bytes of a large photograph live?',
            'Search index',
            'Object store',
            1,
            'The index can find a caption. The object store returns the file.',
        ],
        lessons: [
            lesson(
                'photos',
                'Photo vault',
                'An art school needs to retrieve original images by filename. Replace the metadata store with a file destination.',
                'Remove Database. Add Object store and wire the route again. Each app request fetches the whole photo.',
                'An object store is a good fit for large immutable files. A real gallery may keep separate metadata.',
                { store: 'files', traffic: [30, 70, 10], budget: 24 },
                simple,
                { app: 1, files: 1 }
            ),
            lesson(
                'library',
                'Find a phrase',
                'A library wants ranked matches for a phrase in millions of pages. Design the query path.',
                'Connect an App server to a Search index. The index is prebuilt, so only lookups count here.',
                'An index moves work to ingestion time so reads can find matching terms quickly.',
                { store: 'search', budget: 30, latency: 90 },
                {},
                { app: 1, search: 1 }
            ),
            lesson(
                'seats',
                'Last seat',
                'A theatre needs an immediate, current booking record. Neither a background promise nor a text search can confirm a seat.',
                'Replace the index with a Database. Keep the response synchronous so the user receives the current result.',
                'Checking the authoritative record is one step toward safe booking. Real systems also need atomic writes.',
                { budget: 28, traffic: [40, 85, 40] },
                { app: 1, search: 1 },
                simple
            ),
        ],
    },
    {
        title: 'Share the load',
        topic: 'Horizontal scaling',
        primer: 'Replicas are copies of a running service. A load balancer works like a host sending guests to free tables. One app block represents the entire pool. Select it and use + to add servers. The balancer spreads requests across healthy copies.',
        steps: [
            'Divide the peak by 100 and round up to get the smallest possible app pool.',
            'Place the Balancer before the app. Use + on App server to supply that many machines.',
            'Trace a peak second. If the apps cope but the store drops traffic, size the store next.',
        ],
        math: 'Divide the busiest second by 100 and round up. For 180 requests, two servers provide 200 slots. Without balancing, only the first 100 slots are reachable.',
        trap: 'Fixing the first bottleneck can expose the next. After scaling apps, check how many requests storage can take.',
        check: [
            'How many balanced servers handle 201 requests per second?',
            'Three',
            'Two',
            0,
            'Two have room for 200. The extra request still needs a third.',
        ],
        lessons: [
            lesson(
                'lunch',
                'Lunch rush',
                'A menu service needs to answer 130 orders per second at lunch. Keep the existing database.',
                'The database can take 140. Add a Balancer, wire it before the App server, then increase the app pool to two.',
                'Horizontal scaling adds more machines to the same job.',
                { traffic: [50, 130, 40], budget: 45 },
                simple,
                fleet
            ),
            lesson(
                'idle',
                'Two quiet servers',
                'Two search servers are installed but users keep calling only one. Make both useful.',
                'The app count is already enough. A Balancer in front can distribute requests. No second index is needed.',
                'Capacity only helps when traffic can reach it.',
                { store: 'search', traffic: [55, 155, 40], budget: 48 },
                { app: 2, search: 1 },
                { lb: 1, app: 2, search: 1 }
            ),
            lesson(
                'festival',
                'Festival posters',
                'Three hundred fans request a poster every second. The venue owns only one file store. Find both bottlenecks.',
                'Size the app for 300 and the object pool for 300. Add a balancer and keep the total under budget.',
                'A pipeline is limited by its slowest stage, even if the earlier stage has room.',
                { store: 'files', traffic: [70, 300, 50], budget: 59, latency: 132 },
                { app: 1, files: 1 },
                { lb: 1, app: 3, files: 2 }
            ),
        ],
    },
    {
        title: 'The hot path',
        topic: 'Caching & read locality',
        primer: 'A cache stores reusable answers in memory. A hit returns early. A miss travels to storage. In this model the app checks the cache after receiving a request. The hit percentage comes from the workload, not a knob you can turn up for free.',
        steps: [
            'Find the share of lookups allowed to reuse old results. Fresh data must go to storage.',
            'Size the app for all incoming requests. Subtract cache hits only when sizing the store.',
            'Check p95 too. A spare app can reduce waiting time even when no requests are lost.',
        ],
        math: 'At 300 requests per second and 80% hits, 240 finish in memory. Only 60 reach the database, but all 300 still reach the app pool.',
        trap: 'A cache cannot help when every read must see the newest write. A cold cache also sends every miss onward.',
        check: [
            'A cache after the app hits 90% of 200 requests. How many enter the app?',
            '20',
            '200',
            1,
            'All 200 enter the app first. The database receives 20.',
        ],
        lessons: [
            lesson(
                'short',
                'Short links',
                'A popular URL shortener gets repeated lookups. Keep the link database alive as the app grows.',
                'Put Cache between App server and Database. At a 75% hit rate only 50 of 200 lookups reach the primary.',
                'A tiny set of popular keys can account for most reads.',
                { traffic: [90, 200, 50], cached: 75, budget: 52 },
                fleet,
                { ...fleet, cache: 1 }
            ),
            lesson(
                'autocomplete',
                'Type ahead',
                'Repeated prefix searches flood the search engine. Keep query speed high with a small index.',
                'Use a cache for the repeated 70%. Three balanced apps still see every keystroke.',
                'The index handles only cache misses. Notice how unused index capacity costs more than a cache.',
                { store: 'search', traffic: [120, 280, 90], cached: 70, budget: 65, latency: 96 },
                { app: 2, lb: 1, search: 1 },
                { app: 3, lb: 1, cache: 1, search: 1 }
            ),
            lesson(
                'leaderboard',
                'Live leaderboard',
                'Match results update instantly, so no cached scores are acceptable. Keep the response fast by reducing server utilization.',
                'Remove the cache. Even though one server can fit 98 requests, the cubic delay grows near saturation. Try two with a balancer.',
                'Meeting capacity alone does not guarantee a fast response.',
                { traffic: [55, 98, 40], latency: 82, budget: 46 },
                { ...simple, cache: 1 },
                fleet
            ),
        ],
    },
    {
        title: 'Closer to the edge',
        topic: 'CDNs & tail latency',
        primer: 'A content delivery network (CDN) serves public data near the user before a request reaches your app. This reduces both traffic and round trips. The 95th percentile, or p95, is the response time at or below which 95 out of 100 responses arrive.',
        steps: [
            'Find the fraction of public responses. Multiply by incoming traffic and round down to count edge hits.',
            'Subtract those hits before sizing apps. If an app cache is available, apply its percentage to the remainder.',
            'Compare the slowest response with p95. At least 95% of all replies need to fit the time limit.',
        ],
        math: 'When 90% of 600 requests hit the CDN, only 60 need the origin. Yet 10% are misses, so the 95th percentile can still include an origin trip.',
        trap: 'Private responses cannot be shared just because a CDN is available. Here the brief defines what is safe to reuse.',
        check: [
            'If 98% of responses take 8 ms and 2% take 100 ms, what is p95?',
            '8 ms',
            '100 ms',
            0,
            'The first 95% are inside the fast group. p95 can hide a small slow tail.',
        ],
        lessons: [
            lesson(
                'album',
                'Album launch',
                'Public cover images are requested across continents. Offload the repeat requests before reaching the app.',
                'Put CDN directly after Clients. At peak only 60 of 600 covers need the origin.',
                'An edge hit skips the app and storage, saving more work than a cache behind the app.',
                { traffic: [150, 600, 120], store: 'files', edge: 90, budget: 37 },
                { app: 1, files: 1 },
                { cdn: 1, app: 1, files: 1 }
            ),
            lesson(
                'clips',
                'Clip premiere',
                'A public video is nearly universal. Keep p95 under 12 ms even while the origin is much slower.',
                'Use CDN for the 97% public hits. Even at 1,800 requests per second, one app can serve the remaining 54.',
                'The slowest origin request and the 95th percentile are different measurements.',
                { traffic: [500, 1800, 300], store: 'files', edge: 97, latency: 12, budget: 35 },
                {},
                { cdn: 1, app: 1, files: 1 }
            ),
            lesson(
                'feed',
                'Newsroom feed',
                'Most headlines are public. Many remaining lookups repeat within the app. Fit the rush with only one database.',
                'The CDN leaves 240 of 800 requests. Balance those over three apps. Cache half of that traffic to keep database load at 120.',
                'Hit percentages apply to the stream reaching each layer. They do not add together.',
                { traffic: [300, 800, 200], edge: 70, cached: 50, budget: 76 },
                { cdn: 1, ...fleet },
                { cdn: 1, lb: 1, app: 3, cache: 1, db: 1 }
            ),
        ],
    },
    {
        title: 'Work in the background',
        topic: 'Queues & backpressure',
        primer: 'A queue is a waiting room. The client gets a receipt before the job finishes. Workers pull waiting jobs and send them to storage. Each second the buffer accepts jobs first, then the workers drain it. The simulation checks that nothing is still waiting after recovery.',
        steps: [
            'Check that the user can accept a receipt. If the final result is needed now, keep the work synchronous.',
            'Multiply workers by 80. Subtract that from arrivals each second and carry any waiting jobs forward.',
            'Allow space for arrivals before the next drain. Confirm both the database limit and an empty queue at second 24.',
        ],
        math: 'With 130 jobs arriving and one worker processing 80, the backlog grows by 50 each second. After eight peak seconds it reaches 400. A 600-slot buffer covers the last admission. Recovery at 20 per second drains 60 each second.',
        trap: 'A bigger queue buys time. It cannot fix sustained overload. Extra workers can also overwhelm storage.',
        check: [
            'A queue receives 100 jobs per second and drains 80. What happens after ten seconds?',
            'It empties',
            '200 jobs remain',
            1,
            'The difference of 20 per second accumulates while the burst lasts.',
        ],
        lessons: [
            lesson(
                'mail',
                'Mail receipts',
                'A sign-up form should return a receipt before a slow record write. All accepted jobs must finish.',
                'Use Queue followed by Worker between the app and database. The receipt returns before the database trip.',
                'A fast acknowledgment is a promise. Delivery still matters.',
                { traffic: [30, 65, 20], async: true, latency: 56, budget: 41 },
                simple,
                { ...simple, queue: 1, worker: 1 }
            ),
            lesson(
                'buffer',
                'Absorb the burst',
                'A campaign spikes for eight seconds. Add enough waiting space without overwhelming the single database.',
                'Keep one worker. Admit up to 480 jobs just before the final peak drain. Use two 300-slot units.',
                'Buffer sizing must include the next arriving batch, not just the leftover jobs.',
                { traffic: [45, 130, 20], async: true, latency: 64, budget: 64 },
                batch,
                { ...batch, queue: 2 }
            ),
            lesson(
                'render',
                'Render farm',
                'A studio accepts video jobs, then writes files. Scale processing so the final export finishes on time.',
                'Two workers process 160 jobs per second. A 190 peak creates 240 waiting jobs. Size the buffer for that backlog and the incoming batch.',
                'Workers determine drain speed while a queue determines burst tolerance.',
                { traffic: [90, 190, 100], async: true, store: 'files', latency: 82, budget: 69 },
                { lb: 1, app: 2, queue: 2, worker: 1, files: 1 },
                { lb: 1, app: 2, queue: 2, worker: 2, files: 1 }
            ),
        ],
    },
    {
        title: 'Read at scale',
        topic: 'Replication & freshness',
        primer: 'A read replica copies the primary and answers lookups that can tolerate a little lag. Each handles 100 reads per second. Eligible reads above that capacity fall back to the primary. Every write still goes to the primary. A standby is a separate copy reserved for failure.',
        steps: [
            'Separate operations that need current data from those that tolerate a delay.',
            'Divide the number of eligible reads you need to move by 100. Round up to choose the replica count.',
            'Add overflow reads to writes. This total still has to fit the primary during peak traffic.',
        ],
        math: 'Of 300 operations, 70% or 210 may use a replica. Two replicas take 200. The primary handles 90 writes plus ten overflow reads.',
        trap: 'A user checking a payment immediately after sending it needs the newest state. Route those reads to the primary.',
        check: [
            'What does a read replica do for a write-only stream?',
            'Nothing for write capacity',
            'Doubles writes',
            0,
            'Copies receive changes from the primary and handle only eligible reads.',
        ],
        lessons: [
            lesson(
                'catalog',
                'Book catalogue',
                'Different readers ask about different books. 80% of requests can tolerate a small delay in updates.',
                'A Read replica before Database takes 100 of 180 requests. The remaining 80 fit on the primary.',
                'Replicas help diverse queries even when a cache would rarely hit.',
                { traffic: [70, 180, 50], reads: 80, budget: 52 },
                fleet,
                { ...fleet, replica: 1 }
            ),
            lesson(
                'social',
                'Profile visitors',
                'During a creator spotlight 70% of 300 profile operations are ordinary reads. The rest need the primary.',
                'Three apps handle the peak. Offload at least 160 eligible reads with two replicas.',
                'Excess reads return to the primary rather than disappearing.',
                { traffic: [130, 300, 70], reads: 70, budget: 72 },
                { lb: 1, app: 3, replica: 1, db: 1 },
                { lb: 1, app: 3, replica: 2, db: 1 }
            ),
            lesson(
                'receipt',
                'Read your writes',
                'A wallet shows the new balance immediately. The current route serves stale results. Repair it and meet the latency limit.',
                'Remove Read replica. The 120 current operations fit one primary, with two balanced app servers.',
                'Decide which reads can lag before adding copies. Some workloads cannot use them at all.',
                { traffic: [50, 120, 35], budget: 44, latency: 95 },
                { ...fleet, replica: 1 },
                fleet
            ),
        ],
    },
    {
        title: 'Split the data',
        topic: 'Sharding & skew',
        primer: 'Sharding means dividing records between independent databases. A router uses a key, like a customer ID, to choose the right partition. Each partition can handle 140 operations per second. A standby, if present, is purchased for every partition.',
        steps: [
            'Subtract early replies first. Divide the remaining rate by 140 and round up to estimate database partitions.',
            'For a popular key, multiply its traffic share by the total rate. Check that a single partition can handle it.',
            'If the key alone is too hot, try pacing writes with workers when the brief allows background work.',
        ],
        math: 'Three balanced partitions serve 420 operations per second. If one hot key receives 70% of all requests, that partition fills at 140 ÷ 0.70 = 200 total operations per second, regardless of how many other partitions you add.',
        trap: 'A popular key stays popular after splitting. Buffer background writes to smooth peaks, or rethink the key in a real design.',
        check: [
            'What increases write capacity for many evenly distributed accounts?',
            'A standby',
            'A second partition',
            1,
            'A standby replaces a failed primary. A partition actively stores and processes part of the data.',
        ],
        lessons: [
            lesson(
                'counters',
                'Millions of counters',
                '200 independent counters change per second at peak. Spread updates across the key space.',
                'Select Shard router before Database. Two balanced partitions hold 280 operations per second.',
                'Independent records can scale across multiple writers.',
                { traffic: [80, 200, 60], budget: 64 },
                fleet,
                { ...fleet, shard: 2 }
            ),
            lesson(
                'sensors',
                'Sensor readings',
                'A factory sends 380 independent measurements per second. Size the app and the partition count together.',
                'Round up 380 ÷ 100 for the app pool and 380 ÷ 140 for the partition count. A standby adds cost without throughput.',
                'As a service grows, compute and storage rarely scale at the same rate.',
                { traffic: [110, 380, 130], budget: 100, latency: 127 },
                { ...fleet, shard: 2 },
                { lb: 1, app: 4, shard: 3, db: 1 }
            ),
            lesson(
                'celebrity',
                'One very hot key',
                'One post attracts 70% of all writes. Likes can be processed later. Stop sending more than 200 writes per second to the shards.',
                'Use two workers for 160 writes per second. The 230 peak leaves 560 jobs after eight seconds. Give the queue three units and let 60/s recovery drain it.',
                'Worker throughput limits pressure on the hot shard. Additional partitions alone cannot solve this.',
                { traffic: [100, 230, 60], hot: 70, async: true, latency: 75, budget: 104 },
                { lb: 1, app: 3, shard: 3, db: 1 },
                { lb: 1, app: 3, queue: 3, worker: 2, shard: 2, db: 1 }
            ),
        ],
    },
    {
        title: 'Stay online',
        topic: 'Failover & spare capacity',
        primer: 'A failure removes capacity for the full eight-second peak. A balancer avoids a failed app. Selecting two copies on Database adds an automatic standby for every primary. In this model failover is instant. Real systems also have detection and promotion delays.',
        steps: [
            'Identify the failed component. Count only the machines that remain reachable during the peak.',
            'Add one spare app behind a balancer for an app outage. For database failure, add a standby to every partition.',
            'Trace second 9 and second 17 to compare the failure with recovery. Include all spares in the budget.',
        ],
        math: 'If peak demand needs two servers, install three to survive one failure. This is called N+1. Two database copies still handle only 140 operations per second per partition.',
        trap: 'A read replica is not an automatic standby. Test both a healthy and a failed system.',
        check: [
            'Two apps can handle the peak. How many should be installed to tolerate one outage?',
            'Three',
            'Two',
            0,
            'When one goes down the two remaining servers still cover demand.',
        ],
        lessons: [
            lesson(
                'restart',
                'Rolling restart',
                'One app is down during the 90-request peak. Keep the directory open.',
                'Place a Balancer before two app servers. It sends all traffic to the survivor.',
                'Health-aware routing makes spare capacity usable.',
                { traffic: [40, 90, 25], incident: 'app', budget: 46 },
                simple,
                fleet
            ),
            lesson(
                'ledger',
                'Protect the ledger',
                'The primary fails midway through a payment test. All current writes must still finish.',
                'Select Database and increase copies to two. The standby takes over without changing throughput.',
                'Durability and throughput are separate design decisions.',
                { traffic: [40, 75, 35], incident: 'db', budget: 44 },
                simple,
                { app: 1, db: 2 }
            ),
            lesson(
                'zone',
                'Zone blackout',
                'One app and the database primary disappear at peak. Keep processing 130 orders per second.',
                'Allow for two working apps after losing one. Buy a database standby as well. Inspect the Peak window.',
                'Redundancy at one layer cannot cover a different single point of failure.',
                { traffic: [55, 130, 40], incident: 'zone', budget: 72 },
                fleet,
                { lb: 1, app: 3, db: 2 }
            ),
        ],
    },
    {
        title: 'Protect capacity',
        topic: 'Admission & load shedding',
        primer: 'Unwanted requests, such as duplicates from an overeager client, take app slots before real traffic. A gateway recognizes and filters those extra requests. The delivery target counts legitimate users only. The gateway itself adds four milliseconds to the origin path.',
        steps: [
            'Separate genuine requests from unwanted duplicates. Only the latter may be filtered.',
            'Compare the price of a gateway with the extra app servers needed to handle both kinds of traffic.',
            'Check the valid requests that remain. Filtering cannot fix an undersized database or search index.',
        ],
        math: 'At 90 real requests plus 180 duplicates, an unfiltered service needs three servers. Filtering upstream leaves 90 requests for a single app.',
        trap: 'A gateway cannot reject legitimate requests here. After filtering, you must still provision the full useful workload.',
        check: [
            'Where should duplicate filtering happen to protect app capacity?',
            'After the app',
            'Before the app',
            1,
            'A request has already used a server slot once it reaches the app.',
        ],
        lessons: [
            lesson(
                'duplicates',
                'Duplicate taps',
                'An impatient client retries 180 times during a 90-request peak. Keep legitimate directory lookups working cheaply.',
                'Install a Gateway before the app. The original 90 requests still fit one server.',
                'Early rejection protects useful work and avoids a costly expansion.',
                { traffic: [40, 90, 30], noise: 180, budget: 34 },
                simple,
                { gate: 1, ...simple }
            ),
            lesson(
                'tickets',
                'Ticket window',
                'A launch attracts 280 legitimate seat updates and 350 duplicates per second. Preserve every valid update.',
                'Filter duplicates. Scale the balanced pool to three servers, then use two partitions for the 280 writes.',
                'Filtering and scaling solve separate parts of the surge.',
                { traffic: [90, 280, 80], noise: 350, budget: 83, latency: 133 },
                { gate: 1, ...fleet },
                { gate: 1, lb: 1, app: 3, shard: 2, db: 1 }
            ),
            lesson(
                'discovery',
                'Discovery search',
                'A festival search has many duplicate requests. Half the valid queries repeat. Keep one search unit within its limit.',
                'Filter the 220 duplicates, balance the 300 real searches and cache half of those before the index.',
                'Duplicate filtering protects the app. Caching protects the index.',
                { traffic: [80, 300, 65], noise: 220, cached: 50, store: 'search', budget: 72, latency: 124 },
                { app: 2, lb: 1, search: 1 },
                { gate: 1, lb: 1, app: 3, cache: 1, search: 1 }
            ),
        ],
    },
    {
        title: 'Recovery drills',
        topic: 'Cold starts & draining',
        primer: 'Look beyond steady state. The middle phase may remove a whole acceleration layer or pause processing. First work out peak demand without that layer. Then check that the last eight seconds are enough to catch up.',
        steps: [
            'Draw the route during the failure. A cold cache or bypassed CDN forwards every request to the next service.',
            'For paused workers, multiply arrivals by eight for the accumulated backlog. Allow room for the next batch.',
            'Compare waiting jobs at seconds 16 and 24. Recovery must drain the backlog while new jobs continue to arrive.',
        ],
        math: 'If workers stop for eight seconds at 120 jobs per second, 960 jobs accumulate. With 30 new jobs per second during recovery, two workers drain a net 130 per second, or 1,040 across eight seconds.',
        trap: 'Size the buffer for the first recovery admission too. In this model new jobs arrive before workers resume each second.',
        check: [
            'Workers handle 160 jobs per second. If 30 new jobs arrive each second, how fast does an existing backlog shrink?',
            '130 per second',
            '160 per second',
            0,
            'Subtract arrivals from the service rate to get net drain speed.',
        ],
        lessons: [
            lesson(
                'cold',
                'Empty cache',
                'The catalogue cache is flushed at peak. The 240 requests are mostly ordinary reads. Protect the primary during the cold start.',
                'The peak needs 100 reads offloaded. Use a Read replica as a second line of defense. Removing the cache is another option.',
                'A cache is a performance tool, not a guarantee that the origin will see little traffic.',
                { traffic: [120, 240, 60], cached: 80, reads: 75, incident: 'cold', budget: 72 },
                { lb: 1, app: 3, cache: 1, db: 1 },
                { lb: 1, app: 3, cache: 1, replica: 1, db: 1 }
            ),
            lesson(
                'paused',
                'Workers on pause',
                'Uploads are acknowledged quickly, even while processing pauses at peak. Drain the backlog after processing resumes.',
                'Buffer 960 paused jobs and the first 30 recovery arrivals. Four queue units hold 1,200. Two workers drain faster than new jobs arrive.',
                'Recovery needs spare throughput, not just a deep buffer.',
                {
                    traffic: [50, 120, 30],
                    async: true,
                    incident: 'workers',
                    store: 'files',
                    latency: 66,
                    budget: 78,
                },
                { lb: 1, app: 2, queue: 2, worker: 1, files: 1 },
                { lb: 1, app: 2, queue: 4, worker: 2, files: 1 }
            ),
            lesson(
                'bypass',
                'Edge bypass',
                'A CDN serves almost every thumbnail under normal load. When it goes offline all 360 files must come from the origin.',
                'Size for the full peak. Use four apps and two object stores. Keeping the CDN helps ordinary traffic but costs extra.',
                'A fast edge can hide an undersized origin until traffic suddenly shifts.',
                {
                    traffic: [230, 360, 130],
                    edge: 90,
                    incident: 'edge',
                    store: 'files',
                    latency: 136,
                    budget: 85,
                },
                { cdn: 1, app: 1, files: 1 },
                { cdn: 1, lb: 1, app: 4, files: 2 }
            ),
        ],
    },
    {
        title: 'Launch day',
        topic: 'System design capstones',
        primer: 'Act as the architect for a launch. Write down the peak, subtract safe hits, filter extra traffic, then size the app pool with outage headroom. Check storage and the budget last. Try a second design and compare its trade-offs.',
        steps: [
            'Work from clients toward storage. Remove edge hits and unwanted requests before calculating the app load.',
            'Recalculate capacity after losing the machines in the brief. Check each partition, spare copy and queue.',
            'Test all three windows. Follow one peak second through every block. Then reduce one cost at a time and retest.',
        ],
        math: 'If 75% of 1,600 requests hit the edge, 400 reach the origin. Surviving one app failure requires five balanced servers. Two object stores can deliver all 400 files.',
        trap: 'Peak, latency and cost must pass together. A cheaper design that silently leaves jobs unfinished has not met the brief.',
        check: [
            'When an outage and traffic spike happen together, which demand should you plan for?',
            'Typical traffic with all machines online',
            'Peak traffic on surviving machines',
            1,
            'The surviving system must carry the peak. Count only healthy capacity.',
        ],
        lessons: [
            lesson(
                'stadium',
                'Stadium stream',
                'Serve 1,600 video fragments per second during the final. One server fails. An extra 300 duplicate calls reach the origin.',
                'Serve 75% at the edge and filter duplicates at the gateway. Balance the remaining 400 over four healthy servers plus a spare. Size file delivery for 400.',
                'Media systems combine caching, admission control and spare capacity to survive concentrated demand.',
                {
                    traffic: [600, 1600, 400],
                    edge: 75,
                    noise: 300,
                    incident: 'app',
                    store: 'files',
                    budget: 101,
                    latency: 155,
                },
                { app: 1, files: 1 },
                { cdn: 1, gate: 1, lb: 1, app: 5, files: 2 }
            ),
            lesson(
                'market',
                'Market at midnight',
                'A zone fails during a marketplace sale. Process 480 operations per second. Half can use read replicas. Reject 260 duplicates and keep standby costs low.',
                'Use six apps so five survive. Two replicas absorb 200 reads. Split the remaining 280 operations over two partitions and protect each with a standby.',
                'Replicas can reduce how many expensive primary and standby pairs you need.',
                { traffic: [180, 480, 130], noise: 260, reads: 50, incident: 'zone', budget: 162, latency: 137 },
                { gate: 1, ...fleet },
                { gate: 1, lb: 1, app: 6, replica: 2, shard: 2, db: 2 }
            ),
            lesson(
                'orbital',
                'Orbital telemetry',
                'A satellite fleet sends an eight-second burst while the primary fails. Most events belong to one satellite. Return fast receipts, drop duplicates and finish every write.',
                'Filter the 400 extras. Feed 290 valid jobs into a queue. Two workers stay below the hot limit of 200. Five buffer units cover the peak. Use two partitions with standbys. Recovery drains 140 per second.',
                'You combined admission, scaling, buffering, skew control and failover. Try beating the budget in the lab.',
                {
                    traffic: [110, 290, 20],
                    async: true,
                    hot: 70,
                    noise: 400,
                    incident: 'db',
                    budget: 158,
                    latency: 82,
                },
                {},
                { gate: 1, lb: 1, app: 3, queue: 5, worker: 2, shard: 2, db: 2 }
            ),
        ],
    },
];
export const course = suites.flatMap((s) => s.lessons);
export const lab: Lesson = lesson(
    'lab',
    'Free lab',
    'Choose a workload and explore your own design.',
    '',
    '',
    { traffic: [60, 180, 40], budget: 80, reads: 60 },
    simple,
    fleet
);
export const num = (i: number) => String(i + 1).padStart(2, '0');
export const levelOf = (s: Suite) => levels[Math.floor(suites.indexOf(s) / 3)];
