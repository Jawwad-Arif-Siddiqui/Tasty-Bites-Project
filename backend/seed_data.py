"""Starter menu. Inserted once, the first time the database is initialised."""

_PHOTO = "https://images.unsplash.com/photo-{}?auto=format&fit=crop&q=80&w=800"

# name, restaurant, category, price, photo id, tag, delivery time, delivery fee,
# description, vegetarian, spice level (0-3), search keywords, stock
_ROWS = [
    # --- Fast Food
    ("Mighty Zinger Burger", "KFC", "Fast Food", 650, "1568901346375-23c9450c58cd", "Bestseller", "25-35 mins", 50,
     "Crispy fried chicken fillet with spicy mayo and crunchy lettuce in a toasted sesame bun.", 0, 2, "chicken crispy burger sandwich filling", 60),
    ("Fajita Pizza (Medium)", "Broadway Pizza", "Fast Food", 1299, "1513104890138-7c749659a591", "Popular", "40-50 mins", 0,
     "Chicken fajita, bell peppers and onions under a blanket of gooey mozzarella on hand-stretched dough.", 0, 1, "cheesy chicken pizza sharing family", 45),
    ("Firehouse Beef Burger", "Burger O Clock", "Fast Food", 850, "1594212699903-a162ba76a6d6", "Spicy", "30-40 mins", 70,
     "Juicy flame-grilled beef patty, jalapenos, cheddar and our smoky firehouse sauce.", 0, 3, "beef burger hot smoky filling", 35),
    ("GMC Loaded Fries", "OPTP", "Fast Food", 450, "1576107232684-1279f390859f", None, "20-30 mins", 40,
     "Golden fries piled high with cheese sauce, crispy chicken bites and a spicy drizzle.", 0, 1, "fries snack cheesy sharing light", 50),
    ("Pepperoni Feast Pizza", "Pizza Max", "Fast Food", 1499, "1565299624946-b28f40a0ae38", "New", "35-45 mins", 0,
     "Loaded with double pepperoni, stretchy cheese and a rich tomato basil sauce.", 0, 1, "pizza pepperoni cheesy sharing family", 4),
    ("Double Smash Cheeseburger", "Smash Shack", "Fast Food", 790, "1571091718767-18b5b1457add", "New", "25-35 mins", 60,
     "Two smashed patties with crispy edges, melted cheese, pickles and house sauce.", 0, 0, "beef burger cheesy filling", 40),
    # --- BBQ
    ("Chicken Tikka (Leg)", "Meerut Kabab House", "BBQ", 320, "1599487488170-d11ec9c172f0", "Bestseller", "35-45 mins", 50,
     "Charcoal-grilled leg piece marinated overnight in yogurt and fiery desi spices.", 0, 2, "chicken grilled tikka charcoal", 70),
    ("Beef Seekh Kabab (4pcs)", "Zameer Ansari", "BBQ", 750, "1626777553732-489634937748", "Popular", "40-55 mins", 90,
     "Hand-minced beef kababs with fresh herbs, cooked on skewers over open flame.", 0, 2, "beef grilled seekh kebab", 40),
    ("Chicken Malai Boti Plate", "BBQ Tonight", "BBQ", 850, "1555939594-58d7cb561ad1", None, "30-40 mins", 0,
     "Creamy, melt-in-the-mouth boneless chicken cubes served with chutney and naan.", 0, 0, "chicken creamy mild boti", 30),
    ("Mutton Ribs (Chops)", "Kolachi", "BBQ", 2200, "1544025162-d76694265947", "Chef Pick", "45-60 mins", 100,
     "Slow-cooked, fall-off-the-bone mutton ribs finished on the grill with a smoky glaze.", 0, 1, "mutton ribs chops grilled family party premium", 18),
    ("Behari Kabab Platter", "Bar.B.Q Tonight", "BBQ", 1350, "1558030006-450675393462", "New", "40-50 mins", 80,
     "Tender strips of beef marinated with papaya and roasted spices, served with paratha.", 0, 2, "beef behari kabab platter sharing", 25),
    ("Smoky BBQ Chicken Wings", "Wing Station", "BBQ", 690, "1527477396000-e27163b481c2", "Spicy", "25-35 mins", 40,
     "Crispy wings tossed in a sticky smoky BBQ sauce with a spicy kick.", 0, 2, "wings chicken snack smoky", 45),
    # --- Desi
    ("Chicken Biryani (Full)", "Student Biryani", "Desi", 520, "1631452180519-c014fe946bc7", "Bestseller", "30-40 mins", 0,
     "Fragrant basmati layered with spiced chicken, potatoes and fried onions, served with raita.", 0, 2, "biryani rice chicken filling lunch comfort", 80),
    ("Butter Chicken Handi", "Tandoori Express", "Desi", 1150, "1603894584373-5ac82b2ae398", "Popular", "35-45 mins", 60,
     "Velvety tomato-butter gravy with tender chicken, finished with fresh cream.", 0, 1, "butter chicken creamy curry handi mild", 35),
    ("Chicken Karahi (Half)", "Karahi Boys", "Desi", 1450, "1565557623262-b51c2513a641", "Spicy", "40-50 mins", 0,
     "Wok-cooked with ginger, green chilies and tomatoes, the true desi way.", 0, 3, "karahi chicken hot curry family sharing", 30),
    ("Nihari with Naan", "Waheed Nihari", "Desi", 780, "1585937421612-70a008356fbe", None, "30-40 mins", 50,
     "Slow-cooked beef shank stew, rich and aromatic, topped with ginger and lemon.", 0, 2, "nihari beef stew comfort rainy winter filling", 35),
    ("Chicken Samosa (6 pcs)", "Bombay Sweets", "Desi", 360, "1601050690597-df0568f70950", None, "15-25 mins", 0,
     "Golden crispy pastry parcels stuffed with spiced chicken, served with tamarind chutney.", 0, 2, "samosa snack crispy tea light", 90),
    ("Special Beef Pulao", "Pulao House", "Desi", 640, "1589302168068-964664d93dc0", "New", "30-40 mins", 40,
     "Mildly spiced rice cooked in rich beef yakhni, with kachumber salad on the side.", 0, 1, "pulao rice beef mild lunch", 40),
    # --- Chinese
    ("Chicken Chowmein", "Ginsoy", "Chinese", 890, "1585032226651-759b368d7246", "Popular", "30-40 mins", 0,
     "Stir-fried noodles tossed with chicken strips, crunchy veggies and soy glaze.", 0, 1, "noodles chowmein chicken wok", 50),
    ("Chicken Manchurian", "Bam-Bou", "Chinese", 950, "1525755662778-989d0524087e", None, "35-45 mins", 50,
     "Crispy chicken bites in a tangy, garlicky manchurian sauce.", 0, 2, "manchurian chicken tangy crispy", 30),
    ("Beef Chili Dry", "Chop Chop Wok", "Chinese", 1150, "1540189549336-e6e99c3679fe", "Spicy", "40-50 mins", 80,
     "Wok-seared beef with bell peppers and dried chilies in a bold, smoky sauce.", 0, 3, "beef chili hot wok dry", 28),
    ("Hot & Sour Soup (Family)", "Yuan Tung", "Chinese", 650, "1548943487-a2e4e43b4859", None, "20-30 mins", 0,
     "A comforting family-size bowl, peppery, tangy and full of shredded chicken.", 0, 2, "soup hot sour light comfort rainy cold winter starter", 40),
    ("Steamed Chicken Dumplings", "Dim Sum House", "Chinese", 720, "1563245372-f21724e3856d", "New", "25-35 mins", 40,
     "Delicate steamed dumplings with juicy chicken filling and a chili-soy dip.", 0, 1, "dumplings dimsum steamed light snack", 45),
    ("Egg Fried Rice", "Ginsoy", "Chinese", 560, "1512058564366-18510be2db19", None, "25-35 mins", 0,
     "Fluffy wok-fried rice with scrambled egg, spring onions and a hint of sesame.", 0, 0, "rice egg fried wok mild", 55),
    # --- Sweets
    ("Gulab Jamun (1kg)", "Rehmat-e-Shereen", "Sweets", 1200, "1589119908995-c6837fa14848", "Bestseller", "15-25 mins", 0,
     "Soft khoya dumplings soaked in warm cardamom syrup. A classic for every celebration.", 1, 0, "mithai dessert sweet gulab jamun celebration family", 30),
    ("New York Cheese Cake", "Pie in the Sky", "Sweets", 3500, "1563729784474-d77dbb933a9e", "Popular", "25-35 mins", 150,
     "Rich, creamy cheesecake on a buttery biscuit base with berry compote.", 1, 0, "cake cheesecake dessert creamy premium birthday", 3),
    ("Soft Swirl Cone (Vanilla)", "Kaybees", "Sweets", 250, "1501443762994-82bd5dace89a", None, "10-15 mins", 0,
     "Silky vanilla soft serve in a crispy cone, the perfect quick treat.", 1, 0, "ice cream cone dessert cold light cheap", 80),
    ("Pista Badam Ice Cream", "Peshawari Ice Cream", "Sweets", 300, "1493770348161-369560ae357d", None, "15-20 mins", 0,
     "Traditional kulfi-style scoops loaded with pistachio and almond.", 1, 0, "ice cream kulfi dessert cold sweet cheap", 70),
    ("Chocolate Fudge Cake", "Sweet Tooth", "Sweets", 2400, "1578985545062-69928b1d9587", "New", "25-35 mins", 100,
     "Three layers of moist chocolate sponge, glazed with dark fudge ganache.", 1, 0, "cake chocolate dessert birthday sweet", 20),
    ("Glazed Donuts (Box of 6)", "Donut Lab", "Sweets", 1100, "1551024601-bec78aea704b", "New", "20-30 mins", 0,
     "Fluffy, freshly glazed donuts with assorted toppings and chocolate drizzle.", 1, 0, "donut dessert sweet sharing box", 35),
    # --- Drinks
    ("Mango Milkshake", "Shake Shack Karachi", "Drinks", 380, "1572490122747-3968b75cc699", "Popular", "15-25 mins", 0,
     "Thick and creamy shake made with ripe Sindhri mango and fresh milk.", 1, 0, "shake mango milkshake cold sweet summer drink", 60),
    ("Fresh Orange Juice", "Juice Junction", "Drinks", 320, "1600271886742-f049cd451bba", None, "10-20 mins", 0,
     "Cold-pressed oranges, no added sugar, served chilled.", 1, 0, "juice orange fresh healthy light cold drink", 60),
    ("Iced Caramel Latte", "Coffee Wagon", "Drinks", 520, "1461023058943-07fcbe16d735", "Bestseller", "15-25 mins", 40,
     "Double-shot espresso, cold milk and caramel over ice.", 1, 0, "coffee latte iced caramel cold drink", 50),
    ("Virgin Mint Margarita", "Cool Corner", "Drinks", 340, "1544145945-f90425340c7e", "Popular", "10-20 mins", 0,
     "Refreshing blend of fresh mint, lime and soda. The Karachi summer saviour.", 1, 0, "mint margarita refreshing cold summer drink light", 70),
    ("Fresh Lemonade", "Juice Junction", "Drinks", 220, "1523362628745-0c100150b504", None, "10-15 mins", 0,
     "Tangy hand-squeezed lemonade with a pinch of black salt.", 1, 0, "lemonade lemon refreshing cold summer drink cheap light", 80),
    ("Strawberry Smoothie", "Blend & Co", "Drinks", 420, "1497534446932-c925b458314e", "New", "15-25 mins", 30,
     "Fresh strawberries blended with yogurt and honey.", 1, 0, "smoothie strawberry healthy cold drink light", 40),
    # --- Vegetarian mains
    ("Margherita Pizza (Medium)", "Pizza Max", "Fast Food", 1050, "1574071318508-1cdbab80d002", None, "35-45 mins", 0,
     "Classic tomato, fresh basil and mozzarella on a thin crispy crust.", 1, 0, "pizza veg margherita cheesy sharing family light", 40),
    ("Veg Spring Rolls (6 pcs)", "Dim Sum House", "Chinese", 480, "1496116218417-1a781b1c416c", None, "20-30 mins", 40,
     "Crispy golden rolls stuffed with cabbage, carrot and glass noodles, with sweet chili sauce.", 1, 1, "spring rolls veg snack starter crispy light", 50),
    ("Daal Makhani with Naan", "Tandoori Express", "Desi", 560, "1574484284002-952d92456975", None, "30-40 mins", 0,
     "Slow-simmered black lentils in a buttery, creamy gravy served with warm naan.", 1, 1, "daal lentils veg creamy comfort mild filling rainy lunch", 45),
]

_FIELDS = ("name", "restaurant", "category", "price", "photo", "tag", "delivery_time", "delivery_fee",
           "description", "is_veg", "spice_level", "keywords", "stock")


def menu_items():
    """Return the starter menu as a list of dicts ready for insertion."""
    items = []
    for row in _ROWS:
        item = dict(zip(_FIELDS, row))
        item["image_url"] = _PHOTO.format(item.pop("photo"))
        item["tag"] = item["tag"] or ""
        items.append(item)
    return items
