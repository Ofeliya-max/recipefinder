// ===============================================================
// RecipeFinder - script.js
// Reads the recipes from index.html, checks what the user typed,
// scores and ranks the recipes and shows the one they pick.
//
// Parts of the program (same as my decomposition in Criterion B):
//   1. Input and validation         SC1 - SC4
//   2. Recipe data                   SC5, SC6, SC8 - SC10
//   3. Ingredient matching           SC5, SC9
//   4. Flavor matching and ranking   SC6, SC7
//   5. Portions and calories         SC8, SC10
//   6. Recipe display                SC7 - SC10
// ===============================================================


// ---------------------------------------------------------------
// Settings
// ---------------------------------------------------------------

// every unit the user can pick, and how to change it into g, ml or pcs
const units = {
  g:    { base: "g",   times: 1 },
  kg:   { base: "g",   times: 1000 },
  ml:   { base: "ml",  times: 1 },
  l:    { base: "ml",  times: 1000 },
  tbsp: { base: "ml",  times: 15 },
  tsp:  { base: "ml",  times: 5 },
  pcs:  { base: "pcs", times: 1 }
};

const tastes = ["sweet", "sour", "spicy", "salty"];
const maxServings = 20;
const maxAmount = 100000;

// how much each score counts towards the total
const foodWeight = 0.7;
const tasteWeight = 0.3;

let recipes = [];   // every recipe from the recipe book
let input = null;   // the checked input from the last search
let results = [];   // the ranked list from the last search


// ---------------------------------------------------------------
// 2. Recipe data
// ---------------------------------------------------------------

// turns every <article class="recipe"> in index.html into an object
function loadRecipes() {
  const list = [];
  const cards = document.querySelectorAll("#recipe-book .recipe");

  for (let i = 0; i < cards.length; i++) {
    const card = cards[i];

    const recipe = {
      id: card.dataset.id,
      title: card.querySelector(".recipe-title").textContent,
      photo: card.querySelector(".recipe-photo").getAttribute("src"),
      serves: Number(card.dataset.serves),
      taste: {
        sweet: Number(card.dataset.sweet),
        sour: Number(card.dataset.sour),
        spicy: Number(card.dataset.spicy),
        salty: Number(card.dataset.salty)
      },
      ingredients: [],
      steps: []
    };

    const items = card.querySelectorAll(".recipe-ingredients li");
    for (let j = 0; j < items.length; j++) {
      recipe.ingredients.push({
        name: items[j].dataset.name,
        amount: Number(items[j].dataset.amount),
        unit: items[j].dataset.unit,
        kcal: Number(items[j].dataset.kcal)
      });
    }

    const steps = card.querySelectorAll(".recipe-steps li");
    for (let j = 0; j < steps.length; j++) {
      recipe.steps.push(steps[j].textContent);
    }

    list.push(recipe);
  }
  return list;
}


// ---------------------------------------------------------------
// 1. Input and validation  (SC1, SC2, SC3, SC4)
// ---------------------------------------------------------------

// "Tomatoes " becomes "tomato" so small differences still match
function cleanName(name) {
  let clean = String(name).trim().toLowerCase();
  clean = clean.replace(/\s+/g, " ");   // remove double spaces

  if (clean.endsWith("oes")) {
    clean = clean.slice(0, -2);         // tomatoes -> tomato
  } else if (clean.endsWith("s") && !clean.endsWith("ss")) {
    clean = clean.slice(0, -1);         // carrots -> carrot
  }
  return clean;
}

// rows = [{ name, amount, unit }] exactly as typed in the form.
// Gives back ok (true/false), the errors, and "have":
// what the user has, changed into g, ml or pcs.
// Tested by S1 - S5 and F4.
function checkInput(rows, servingsText, taste) {
  const errors = [];
  const have = {};

  if (rows.length === 0) {
    errors.push("Add at least one ingredient.");
  }

  for (let i = 0; i < rows.length; i++) {
    const row = rows[i];
    const label = "Ingredient " + (i + 1);
    const before = errors.length;   // errors before this row

    const name = cleanName(row.name);
    const amountText = String(row.amount).trim();
    const amount = Number(amountText);
    const unit = units[row.unit];

    // name
    if (name === "") {
      errors.push(label + ": enter a name.");
    } else if (!/^[a-z][a-z ]*$/.test(name)) {
      errors.push(label + ": the name can only contain letters and spaces.");
    } else if (have[name] !== undefined) {
      errors.push(label + ": " + name + " is listed twice.");
    }

    // amount
    if (amountText === "" || isNaN(amount)) {
      errors.push(label + ": enter the quantity as a number.");
    } else if (amount <= 0) {
      errors.push(label + ": the quantity must be more than 0.");
    } else if (amount > maxAmount) {
      errors.push(label + ": the quantity is too large.");
    }

    // unit
    if (unit === undefined) {
      errors.push(label + ": choose a unit.");
    }

    // only keep the row if it added no errors
    if (errors.length === before) {
      have[name] = { amount: amount * unit.times, unit: unit.base };
    }
  }

  // servings: a whole number from 1 to 20 (SC2)
  const servings = Number(String(servingsText).trim());
  if (!Number.isInteger(servings) || servings < 1 || servings > maxServings) {
    errors.push("Servings must be a whole number from 1 to " + maxServings + ".");
  }

  // flavor (SC3)
  if (tastes.indexOf(taste) === -1) {
    errors.push("Choose a flavor: sweet, sour, spicy or salty.");
  }

  return {
    ok: errors.length === 0,
    errors: errors,
    have: have,
    servings: servings,
    taste: taste
  };
}


// ---------------------------------------------------------------
// 5. Portions and calories  (SC8, SC10)
// ---------------------------------------------------------------

// pieces go to the nearest half (you can't use 0.37 of an egg),
// grams and millilitres go to the nearest whole number
function roundAmount(amount, unit) {
  if (unit === "pcs") {
    return Math.max(0.5, Math.round(amount * 2) / 2);
  }
  return Math.max(1, Math.round(amount));
}

// Makes a NEW list of ingredients for the servings chosen.
// The recipe itself is not changed, so the next search still works (S16).
// Tested by S13 - S16 and F8.
function scaleRecipe(recipe, servings) {
  const ratio = servings / recipe.serves;
  const list = [];

  for (let i = 0; i < recipe.ingredients.length; i++) {
    const item = recipe.ingredients[i];
    const exact = item.amount * ratio;

    list.push({
      name: item.name,
      unit: item.unit,
      kcal: item.kcal,
      exact: exact,                          // used for the maths
      amount: roundAmount(exact, item.unit)  // shown on the screen
    });
  }
  return list;
}

// kcal is for 100 g / 100 ml, or for one piece
// Tested by S17 - S19 and F10.
function getCalories(list, servings) {
  let total = 0;

  for (let i = 0; i < list.length; i++) {
    const item = list[i];
    if (item.unit === "pcs") {
      total = total + item.exact * item.kcal;
    } else {
      total = total + (item.exact / 100) * item.kcal;
    }
  }

  return {
    total: Math.round(total),
    each: Math.round(total / servings)
  };
}


// ---------------------------------------------------------------
// 3. Ingredient matching  (SC5, SC9)
// ---------------------------------------------------------------

// For every ingredient: part = have / need (never more than 1).
// The score is the average part out of 100.
// Tested by S6 - S8, S21 and F5.
function matchFood(recipe, have, servings) {
  const list = scaleRecipe(recipe, servings);
  const missing = [];
  let sum = 0;
  let used = 0;   // how many of the recipe's ingredients the user has

  for (let i = 0; i < list.length; i++) {
    const item = list[i];
    // the recipe name is cleaned too, so "red lentils" matches (S21)
    const mine = have[cleanName(item.name)];

    let got = 0;
    if (mine !== undefined && mine.unit === item.unit) {
      got = mine.amount;
    }

    const part = Math.min(1, got / item.exact);
    sum = sum + part;

    if (got > 0) {
      used++;
    }

    if (part < 1) {
      missing.push({
        name: item.name,
        unit: item.unit,
        short: item.exact - got,
        wrongUnit: mine !== undefined && mine.unit !== item.unit
      });
    }
  }

  return {
    score: Math.round((sum / list.length) * 100),
    used: used,
    missing: missing
  };
}


// ---------------------------------------------------------------
// 4. Flavor matching and ranking  (SC6, SC7)
// ---------------------------------------------------------------

// the recipe's level (0 to 5) for the chosen flavor, out of 100
// Tested by S9 and F6.
function matchTaste(recipe, taste) {
  return Math.round((recipe.taste[taste] / 5) * 100);
}

// for sort(): highest total first, then fewer missing,
// then A to Z so equal scores always come out in the same order (S11)
function compare(a, b) {
  if (b.total !== a.total) {
    return b.total - a.total;
  }
  if (a.missing.length !== b.missing.length) {
    return a.missing.length - b.missing.length;
  }
  return a.recipe.title.localeCompare(b.recipe.title);
}

// Tested by S10 - S12, S20, F7 and F11.
function rankRecipes(allRecipes, input) {
  const list = [];

  for (let i = 0; i < allRecipes.length; i++) {
    const recipe = allRecipes[i];
    const food = matchFood(recipe, input.have, input.servings);

    // skip recipes that use none of the user's ingredients
    if (food.used === 0) {
      continue;
    }

    const tasteScore = matchTaste(recipe, input.taste);
    const total = Math.round(foodWeight * food.score + tasteWeight * tasteScore);

    list.push({
      recipe: recipe,
      total: total,
      foodScore: food.score,
      tasteScore: tasteScore,
      missing: food.missing
    });
  }

  list.sort(compare);
  return list;
}


// ---------------------------------------------------------------
// 6. Recipe display - screen 1: the ingredient rows (SC1)
// ---------------------------------------------------------------

function addRow() {
  const row = document.createElement("div");
  row.className = "row";

  const nameBox = document.createElement("input");
  nameBox.type = "text";
  nameBox.className = "ing-name";
  nameBox.placeholder = "Ingredient, e.g. tomato";

  const amountBox = document.createElement("input");
  amountBox.type = "number";
  amountBox.className = "ing-qty";
  amountBox.placeholder = "Amount";
  amountBox.step = "any";

  const unitBox = document.createElement("select");
  unitBox.className = "ing-unit";
  for (const u in units) {
    const option = document.createElement("option");
    option.value = u;
    option.textContent = u;
    unitBox.appendChild(option);
  }

  const removeButton = document.createElement("button");
  removeButton.type = "button";
  removeButton.className = "remove";
  removeButton.title = "Remove";
  removeButton.textContent = "×";
  removeButton.addEventListener("click", function () {
    row.remove();
  });

  row.appendChild(nameBox);
  row.appendChild(amountBox);
  row.appendChild(unitBox);
  row.appendChild(removeButton);
  document.getElementById("ingredient-rows").appendChild(row);
}

// reads every row of the form into a list
function readRows() {
  const rows = [];
  const boxes = document.querySelectorAll("#ingredient-rows .row");

  for (let i = 0; i < boxes.length; i++) {
    rows.push({
      name: boxes[i].querySelector(".ing-name").value,
      amount: boxes[i].querySelector(".ing-qty").value,
      unit: boxes[i].querySelector(".ing-unit").value
    });
  }
  return rows;
}

function showErrors(errors) {
  const box = document.getElementById("errors");
  box.innerHTML = "";

  for (let i = 0; i < errors.length; i++) {
    const item = document.createElement("li");
    item.textContent = errors[i];
    box.appendChild(item);
  }
  box.hidden = errors.length === 0;
}

function clearForm() {
  document.getElementById("ingredient-rows").innerHTML = "";
  addRow();
  addRow();
  document.getElementById("servings").value = 2;

  const radios = document.querySelectorAll('input[name="flavor"]');
  for (let i = 0; i < radios.length; i++) {
    radios[i].checked = false;
  }

  showErrors([]);
  document.getElementById("results-screen").hidden = true;
  document.getElementById("detail-screen").hidden = true;
}


// ---------------------------------------------------------------
// 6. Recipe display - screen 2: the ranked list (SC5, SC6, SC7)
// ---------------------------------------------------------------

function findRecipes() {
  const picked = document.querySelector('input[name="flavor"]:checked');
  let taste = "";
  if (picked !== null) {
    taste = picked.value;
  }

  const checked = checkInput(readRows(), document.getElementById("servings").value, taste);
  showErrors(checked.errors);
  document.getElementById("detail-screen").hidden = true;

  // stop here if anything is wrong (SC4)
  if (!checked.ok) {
    document.getElementById("results-screen").hidden = true;
    return;
  }

  input = checked;
  results = rankRecipes(recipes, input);
  showList();
}

function showList() {
  const list = document.getElementById("results");
  const summary = document.getElementById("results-summary");
  list.innerHTML = "";

  if (results.length === 0) {
    summary.textContent = "No recipes use any of these ingredients. Try adding more.";
  } else {
    summary.textContent = results.length + " recipes found for " + input.servings +
      " servings, " + input.taste + " flavor. Click a recipe to see it.";
  }

  for (let i = 0; i < results.length; i++) {
    const result = results[i];
    const item = document.createElement("li");

    const photo = document.createElement("img");
    photo.className = "thumb";
    photo.src = result.recipe.photo;
    photo.alt = result.recipe.title;
    watchPhoto(photo);

    // calories per serving for the number of people chosen (SC10)
    const kcal = getCalories(scaleRecipe(result.recipe, input.servings), input.servings);

    const body = document.createElement("div");
    body.className = "card-body";

    const top = document.createElement("div");
    top.className = "card-top";

    const title = document.createElement("strong");
    title.textContent = result.recipe.title;

    const score = document.createElement("span");
    score.className = "score";
    score.textContent = result.total + "%";

    const info = document.createElement("span");
    info.className = "small";
    info.textContent = "Ingredients " + result.foodScore + "% · Flavor " +
      result.tasteScore + "% · " + result.missing.length + " missing";

    const kcalLine = document.createElement("span");
    kcalLine.className = "kcal-line";
    kcalLine.textContent = kcal.each + " kcal per serving";

    top.appendChild(title);
    top.appendChild(score);
    body.appendChild(top);
    body.appendChild(info);
    body.appendChild(kcalLine);
    item.appendChild(photo);
    item.appendChild(body);

    // open this recipe when it is clicked
    item.addEventListener("click", function () {
      showRecipe(i);
    });

    list.appendChild(item);
  }

  document.getElementById("results-screen").hidden = false;
  document.getElementById("detail-screen").hidden = true;
  document.getElementById("results-screen").scrollIntoView({ behavior: "smooth" });
}


// ---------------------------------------------------------------
// 6. Recipe display - screen 3: one recipe (SC8, SC9, SC10)
// ---------------------------------------------------------------

function amountText(amount, unit) {
  return amount + " " + unit;
}

// one box of the calorie panel, e.g. "331 kcal per serving"
function kcalTile(number, text) {
  const tile = document.createElement("div");
  tile.className = "kcal-tile";

  const big = document.createElement("span");
  big.className = "kcal-number";
  big.textContent = number;

  tile.appendChild(big);
  tile.appendChild(document.createTextNode(text));
  return tile;
}

// Tested by F8, F9 and F10.
function showRecipe(index) {
  const result = results[index];
  const servings = input.servings;
  const list = scaleRecipe(result.recipe, servings);
  const kcal = getCalories(list, servings);

  const bigPhoto = document.getElementById("detail-photo");
  bigPhoto.src = result.recipe.photo;
  bigPhoto.alt = result.recipe.title;

  document.getElementById("detail-title").textContent = result.recipe.title;
  document.getElementById("detail-servings").textContent = servings;
  // calorie panel: total and per serving (SC10)
  const kcalBox = document.getElementById("detail-calories");
  kcalBox.innerHTML = "";
  kcalBox.appendChild(kcalTile(kcal.total, " kcal in total"));
  kcalBox.appendChild(kcalTile(kcal.each, " kcal per serving"));

  // table: what the recipe needs and what the user has (SC8)
  const table = document.querySelector("#detail-ingredients tbody");
  table.innerHTML = "";

  for (let i = 0; i < list.length; i++) {
    const item = list[i];
    const mine = input.have[cleanName(item.name)];

    let mineText = "none";
    let enough = false;
    if (mine !== undefined) {
      mineText = amountText(mine.amount, mine.unit);
      enough = mine.unit === item.unit && mine.amount >= item.exact;
    }

    const row = document.createElement("tr");
    const nameCell = document.createElement("td");
    const needCell = document.createElement("td");
    const haveCell = document.createElement("td");

    nameCell.textContent = item.name;
    needCell.textContent = amountText(item.amount, item.unit);
    haveCell.textContent = mineText;
    haveCell.className = enough ? "ok" : "short";   // green or red

    row.appendChild(nameCell);
    row.appendChild(needCell);
    row.appendChild(haveCell);
    table.appendChild(row);
  }

  // what is missing or short (SC9)
  const box = document.getElementById("detail-missing");
  box.innerHTML = "";

  if (result.missing.length === 0) {
    box.textContent = "You have everything you need.";
  } else {
    const heading = document.createElement("strong");
    heading.textContent = "You still need:";
    const missingList = document.createElement("ul");

    for (let i = 0; i < result.missing.length; i++) {
      const m = result.missing[i];
      const line = document.createElement("li");

      if (m.wrongUnit) {
        line.textContent = m.name + " (your unit does not match " + m.unit + ")";
      } else {
        line.textContent = amountText(roundAmount(m.short, m.unit), m.unit) + " more " + m.name;
      }
      missingList.appendChild(line);
    }

    box.appendChild(heading);
    box.appendChild(missingList);
  }

  // method (SC9)
  const stepList = document.getElementById("detail-steps");
  stepList.innerHTML = "";
  for (let i = 0; i < result.recipe.steps.length; i++) {
    const step = document.createElement("li");
    step.textContent = result.recipe.steps[i];
    stepList.appendChild(step);
  }

  document.getElementById("results-screen").hidden = true;
  document.getElementById("detail-screen").hidden = false;
  document.getElementById("detail-screen").scrollIntoView({ behavior: "smooth" });
}


// ---------------------------------------------------------------
// Photos
// ---------------------------------------------------------------

// a plain beige picture saying "no photo", used when a real photo
// can't load (for example with no internet)
const noPhoto = "data:image/svg+xml," + encodeURIComponent(
  '<svg xmlns="http://www.w3.org/2000/svg" width="400" height="300">' +
  '<rect width="400" height="300" fill="#e9dccb"/>' +
  '<text x="200" y="160" font-family="Georgia" font-size="22" fill="#8a7768" text-anchor="middle">no photo</text>' +
  '</svg>');

function usePlaceholder(img) {
  if (img.src !== noPhoto) {
    img.src = noPhoto;
  }
}

function watchPhoto(img) {
  img.addEventListener("error", function () {
    usePlaceholder(img);
  });
  // it may have failed already before this ran
  if (img.complete && img.naturalWidth === 0) {
    usePlaceholder(img);
  }
}


// ---------------------------------------------------------------
// Recipe book: add calories per serving to every card (SC10)
// ---------------------------------------------------------------

function showBookCalories() {
  const cards = document.querySelectorAll("#recipe-book .recipe");

  for (let i = 0; i < cards.length; i++) {
    const recipe = recipes[i];   // same order as the cards
    const kcal = getCalories(scaleRecipe(recipe, recipe.serves), recipe.serves);
    cards[i].querySelector(".recipe-info").textContent =
      "Serves " + recipe.serves + " · " + kcal.each + " kcal per serving";
  }
}


// ---------------------------------------------------------------
// Start-up: runs once when the page has loaded
// ---------------------------------------------------------------

recipes = loadRecipes();
showBookCalories();

const bookPhotos = document.querySelectorAll(".recipe-photo");
for (let i = 0; i < bookPhotos.length; i++) {
  watchPhoto(bookPhotos[i]);
}
watchPhoto(document.getElementById("detail-photo"));

document.getElementById("add-row").addEventListener("click", addRow);
document.getElementById("find").addEventListener("click", findRecipes);
document.getElementById("clear").addEventListener("click", clearForm);
document.getElementById("back").addEventListener("click", showList);

// start with two empty rows
addRow();
addRow();
