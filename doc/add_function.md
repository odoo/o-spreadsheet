- [Adding a new custom function](#adding-a-new-custom-function)
  - [Compute function](#compute-function)
  - [Returning a format](#returning-a-format)
  - [Argument definition](#argument-definition)
    - [Optional arguments and default values](#optional-arguments-and-default-values)
    - [Arguments with errors](#arguments-with-errors)
    - [Repeating arguments](#repeating-arguments)
  - [Argument types](#argument-types)
  - [Export to xlsx file](#export-to-xlsx-file)
- [Returning an array (spilling)](#returning-an-array-spilling)
  - [Spill errors](#spill-errors)
  - [Automatic vectorization](#automatic-vectorization)
- [Raising an error](#raising-an-error)
- [Casting and converting arguments](#casting-and-converting-arguments)
- [Looping over arguments](#looping-over-arguments)
  - [Processing all values of a specific reference argument](#processing-all-values-of-a-specific-reference-argument)
  - [Processing all values of all arguments at once](#processing-all-values-of-all-arguments-at-once)
- [Custom external dependency](#custom-external-dependency)
- [Connecting to an external API](#connecting-to-an-external-api)

## Adding a new custom function

The `addFunction` method takes a name, and a function description which should
implement the [`AddFunctionDescription`](https://github.com/odoo/o-spreadsheet/blob/49285322f75dda2d5bab4aea04daa2a3d6c28370/src/types/functions.ts#L31) interface. `addFunction` will return an object to allow chain calls.

Below is a skeleton example to add multiple functions.

```ts
const { addFunction } = spreadsheet;

const MY_FUNC_1 = {
  description: "...",
  compute: ...,
  args: ...
};
const MY_FUNC_2 = {
  description: "...",
  compute: ...,
  args: ...
};
addFunction("MY.FUNC", MY_FUNC_1).addFunction("MY.SECOND.FUNC", MY_FUNC_2);
```

The properties of a function are:

| property                             | type                    |                                                                             |
| ------------------------------------ | ----------------------- | --------------------------------------------------------------------------- |
| `description`                        | string                  | function description shown as help for the user when he types the formula   |
| [`compute`](#compute-function)       | function                | function called to evaluate the formula                                     |
| [`args`](#argument-definition)       | ArgDefinition[]         | arguments the user has to provide, in order.                                |
| `category`                           | string (optional)       | category under which the function is listed in the "Insert > Function" menu |
| `hidden`                             | boolean (default=false) | hide the function from the "Insert > Function" menu and the autocomplete    |
| [`isExported`](#export-to-xlsx-file) | boolean (default=false) | mark the function as exportable to Microsoft Excel                          |

Let's take a look at each property one by one.

### Compute function

The `compute` property is a javascript function called to actually compute the function.
It receives its arguments and should return the function result.

Each argument is received as an object `{ value, format }`: `value` is the value of the
argument and `format` its format, if any. Use the [casting helpers](#casting-and-converting-arguments)
to read the value with the type you need.

```ts
const { arg, toNumber } = spreadsheet.helpers;

const CELSIUS_TO_FAHRENHEIT = {
  args: [arg("temperature_in_celsius (number)", "a temperature, expressed in celsius.")],
  compute: function (temperatureInCelsius) {
    return toNumber(temperatureInCelsius, this.locale) * 1.8 + 32;
  }
  ...,
};
addFunction("CELSIUS.TO.FAHRENHEIT", CELSIUS_TO_FAHRENHEIT);
```

Dependencies are resolved automatically and already computed. Given the formula
`=CELSIUS.TO.FAHRENHEIT(A1)` and the value of `A1` being `21`,
when the `compute` function above is called, `temperatureInCelsius` is `{ value: 21 }`
(with the format of `A1`, if it has one).

An argument which is a range (e.g. `A1:B3`) is received as a 2D array of `{ value, format }`
objects, indexed column first. See [Argument types](#argument-types).

The function can return a raw value (number, string, boolean) or an object `{ value, format }`.

> The `compute` function is **_called after any change on a sheet_**
> during the evaluation of a worksheet. The execution of compute is synchronous, so the user
> will be stuck until all the compute functions execute completely.
> That means that **_it should be fast_**.

### Returning a format

To control how its result is displayed, `compute` can return an object `{ value, format }`
instead of a raw value.

If an argument comes from a reference cell, its `format` is the cell format.
If the argument value is the result of another function, its `format` is the format
returned by that function.

Note that a user-defined format takes precedence over the returned format.

It can be used to

- **Force a given format**

  The `DATE` function below forces its result to be displayed as a date.

```ts
const DATE = {
  description: "Converts year/month/day into a date.",
  args: [
    arg("year (number)", "The year component of the date."),
    arg("month (number)", "The month component of the date."),
    arg("day (number)", "The day component of the date."),
  ],
  compute: function (year, month, day) {
    // ...
    return { value: result, format: this.locale.dateFormat };
  },
};
```

- **Preserve an argument format**

  The `UMINUS` function below preserves its argument format, be it a cell reference
  format (`=UMINUS(A1)`) or the format returned by another function (`=UMINUS(DATE(2024, 1, 1))`)

```ts
const UMINUS = {
  description: "A number with the sign reversed.",
  args: [
    arg(
      "value (number)",
      "The number to have its sign reversed. Equivalently, the number to multiply by -1."
    ),
  ],
  compute: function (value) {
    return {
      value: -toNumber(value, this.locale),
      format: value?.format,
    };
  },
};
```

### Argument definition

Arguments are declared using an array of `Argument`, which can be created with
`arg` function (`[arg("<arg name> (<arg type>, <other attributes>)", "<description>")]`)

```ts
const { arg } = spreadsheet.helpers; // get the arg function

const MY_FUNC = {
  args: [
    arg("first_param (string)", "description of first parameter"),
    arg("second_param (boolean, default=false)", "description of second parameter"),
  ],
  compute: function (firstParam, secondParam = { value: false }) {
    ...
  }
  ...,
};
```

The table below shows all attributes.

| property                            | type                       |                                             |
| ----------------------------------- | -------------------------- | ------------------------------------------- |
| `type`                              | [ArgType](#argument-types) | the argument type                           |
| `optional`                          | boolean (default=false)    | defines that a parameters is optional       |
| [`repeating`](#repeating-arguments) | boolean (default=false)    | accept multiple parameters of the same type |
| `default`                           | any                        | default value shown to the user             |

Arguments without additional attribute must be first, then with `optional` or `default` and finally `repeating` arguments.

> With `repeating` and `default` attributes, `optional` can be omitted.

Note that you can use a long version of these parameters without using the `arg` function.

```ts
[
  arg("first_param (string)", "description of first parameter"),
  arg("second_param (boolean, default=false)", "description of second parameter"),
];
```

is equivalent to

```ts
[
  {
    name: "first_param",
    type: ["STRING"],
    description: "description of first parameter",
  },
  {
    name: "second_param",
    type: ["BOOLEAN"],
    description: "description of second parameter",
    default: true,
    defaultValue: "false",
  },
];
```

> The `arg` function also sets the `acceptMatrix`, `acceptMatrixOnly` and `acceptErrors` flags
> from the argument types. With the long version, you must set them yourself.

#### Optional arguments and default values

When an optional argument is not given (e.g. `=MY.FUNC("a")` or `=MY.FUNC("a", )`), `compute`
receives `undefined` for it. The `default` value is only shown to the user in the function
help: it is not given to `compute`. Use a default value in the `compute` parameters instead,
as in the example above.

#### Arguments with errors

All the arguments are evaluated before `compute` is called. If an argument is an error
(e.g. `=MY.FUNC(1/0)`), `compute` is not called and the function returns that error, unless
the argument type is `any` or `range`. In that case, `compute` receives the error as
`{ value: "#DIV/0!", message: "..." }` and decides what to do with it.

The `IFERROR` function below uses `any` arguments to catch the errors of its first argument.

```ts
const { arg, isEvaluationError } = spreadsheet.helpers;

const IFERROR = {
  description: "Value if it is not an error, otherwise 2nd argument.",
  args: [
    arg("value (any)", "The value to return if value itself is not an error."),
    arg(
      `value_if_error (any, default="empty")`,
      "The value the function returns if value is an error."
    ),
  ],
  compute: function (value, valueIfError = { value: "" }) {
    return isEvaluationError(value?.value) ? valueIfError : value;
  },
};
```

Errors inside a range are not filtered out, even for other types: the
[casting helpers](#casting-and-converting-arguments) throw them when they read them, so the
function returns the first error it reads.

#### Repeating arguments

Repeating arguments are used to accept a variable number of arguments. It can be translated to a rest parameter in the javascript `compute` function.

The `SUM` function below receives one argument (`value1`) and any number of additional arguments (`value2`).

```ts
const SUM = {
  description: "Sum of a series of numbers and/or cells.",
  args: [
      arg("value1 (number, range<number>)", "The first number or range to add together."),
      arg("value2 (number, range<number>, repeating)", "Additional numbers or ranges to add to value1."),
  ],
  compute: function (...values) {
    ...
  },
};
```

> You can use **multiple repeating arguments**

### Argument types

[`ArgType`](https://github.com/odoo/o-spreadsheet/blob/49285322f75dda2d5bab4aea04daa2a3d6c28370/src/types/functions.ts#L4)

An argument can be a single value or a 2D matrix of values when working on ranges (e.g. `SUM(A1:A10)`).

The basic values can be `"ANY"`, `"BOOLEAN"`, `"DATE"`, `"NUMBER"` or `"STRING"`.

With their range counter part being: `"RANGE"`, `"RANGE<BOOLEAN>"`, `"RANGE<DATE>"`, `"RANGE<NUMBER>"` or `"RANGE<STRING>"`.

If a range is given to an argument which expects a single value, the function is
[vectorized](#automatic-vectorization): it is called once per value of the range and its result spills.

If an argument only accepts range types (e.g. `"range<number>"` alone), giving it a plain
value (e.g. `=MY.FUNC(42)`) results in an error: the argument must be a reference to a cell or range.

`"META"` is a special type. A `"META"` parameter is a reference that is not processed by o-spreadsheet.
Ex: in `=row(A1)` where the parameter of `row` is defined as meta, the compute function will receive the
string `"A1"` in its first parameter, and not the value of the cell A1.

### Export to xlsx file

`isExported: true` marks the function as exportable in Microsoft Excel. If set to `false`, cells
with formula containing the function will be exported with its result as a static value.

> ⚠ warning: If you are using `isExported: true`, make sure that both the function name and
> behaviour you defined match those in Microsoft Excel.

## Returning an array (spilling)

A `compute` function can return a 2D array instead of a single value. The result then
**spills**: the first value is shown in the formula cell and the other values are written
into the cells to the right of it and below it. Those cells keep no content of their own;
they only show the values of the array formula, and other formulas can reference them like
any other cell.

The array is indexed **column first**: `result[col][row]`. Each value can be a raw value or
a `{ value, format }` object, like a single result.

```ts
const MULTIPLICATION_TABLE = {
  description: "A multiplication table of the given size.",
  args: [arg("size (number)", "The number of rows and columns of the table.")],
  compute: function (size) {
    const n = toNumber(size, this.locale);
    const result = [];
    for (let col = 0; col < n; col++) {
      result.push([]);
      for (let row = 0; row < n; row++) {
        result[col].push((col + 1) * (row + 1));
      }
    }
    return result; // result[col][row]
  },
};
```

With `=MULTIPLICATION.TABLE(3)` in `A1`, the 3x3 table fills `A1:C3`.

Some things to know:

- A 1x1 array is treated as a single value and does not spill.
- An empty array (`[]` or `[[]]`) evaluates to `0`.
- `null` or `undefined` values in the array are shown as `0`.
- The spilled values are recomputed each time the formula is evaluated. When the formula
  changes or is removed, the cells it spilled into are cleared.

### Spill errors

The result does not spill if the cells it needs are not available. Instead, the formula
cell shows a `#SPILL!` error and nothing is written in the other cells. This happens when:

- a cell in the spill zone is not empty: it has content, or it shows a value spilled by another
  array formula. The error goes away as soon as the cell is emptied;
- the spill zone contains merged cells;
- the sheet does not have enough rows or columns to hold the result. Rows and columns are
  never added automatically.

### Automatic vectorization

When a range is given to an argument that expects a single value (any type which is not
a `range` type), the function does not receive the whole range. Instead, `compute` is
called once per value of the range, and the results are gathered into an array that spills
with the same shape as the range.

For example, `COS` takes a single number, so `=COS(A1:B3)` calls `COS` six times and
spills a 2x3 array of cosines. On the other hand, `SUM` declares `range<number>` arguments
and receives the whole range, so `=SUM(A1:B3)` returns a single value.

When several arguments are vectorized:

- a single row (or single column) is repeated along the other dimension, so
  `=MY.FUNC(A1:A3, B1:D1)` returns a 3x3 array with every combination;
- arguments of different sizes give a result as large as the largest one, and the positions
  missing in the smaller arguments get a `#N/A` error.

A 1x1 range (e.g. a single cell reference) is passed as a single value and does not trigger
vectorization.

## Raising an error

Throwing an `EvaluationError` in the `compute` function puts the cell in error with the
given message. The error type is `#ERROR` by default; another one can be given as second
parameter, using `CellErrorType` (e.g. `CellErrorType.NotAvailable` for `#N/A`).

The special string [[FUNCTION_NAME]] will be replaced by the actual function name before showing
it to the user, so you can define utility functions and reuse them to validate arguments.

```ts
const { EvaluationError, CellErrorType } = spreadsheet;

const NEW_FORMULA = {
  compute : function (value1, value2)  {
    if (toNumber(value1, this.locale) === 0 && toNumber(value2, this.locale) === 0) {
      throw new EvaluationError("function [[FUNCTION_NAME]] expect at least a non-zero value");
    }
    // ...
  }
  ...,
}
```

Any other thrown error (e.g. `throw new Error("...")`) is considered as a bug in the function:
the cell shows `#ERROR` with a generic "unexpected error" message, and the error is logged in the browser console for debugging.

## Casting and converting arguments

See [src/functions/helpers.ts](../src/functions/helpers.ts)

Takes an argument (`{ value, format }`) or a raw value and converts it to the specific type,
taking o-spreadsheet specific considerations into account. If the value is an error, it is thrown.

These helpers are available in `spreadsheet.helpers`:

- `toNumber`(value, locale: Locale): number
- `toString`(value): string
- `toBoolean`(value): boolean
- `toJsDate`(value, locale: Locale): DateTime

The `locale` is available in the `compute` function as `this.locale`.

## Looping over arguments

See [src/functions/helpers.ts](../src/functions/helpers.ts)

> These helpers are used by the built-in functions. They are not part of `spreadsheet.helpers`.

Most formula can take cell references as argument, ranges or list of ranges, like `=sum(A2)`, `=sum(a2,b5)` and `=sum(a2,a3, a5:b10)`.
Treating arguments of type Range is difficult because the `compute` function doesn't know in
advance the kind of reference the user will use it their formula.
These helpers will treat all cases and call a sub-function on every value referenced in the formula.

### Processing all values of a specific reference argument

- `visitAny`(args: Arg[], callback: (arg: FunctionResultObject) => void): void

```javascript
export const WORKDAY_INTL = {
  description: "Net working days between two dates (specifying weekends).",
  args: [
    arg("start_date (date)", "The date from which to begin counting."),
    arg("num_days (number)", "The number of working days to advance from start_date. If negative, counts backwards."),
    arg("weekend (any, default=1)", "A number or string representing which days of the week are considered weekends."),
    arg("holidays (date, range<date>, optional)", "A range or array constant containing the dates to consider holidays."), // <--
  ],
  compute: function (startDate, numDays, weekend = { value: 1 }, holidays = undefined) {
    // [...]
    let timesHoliday = new Set();
    if (holidays !== undefined) { // <--
      // if the user provided any holidays, all of them will be added to timesHoliday set, no matter how the user entered them
      visitAny([holidays], (h) => {
        const holiday = toJsDate(h, this.locale);
        timesHoliday.add(holiday.getTime());
      });
    }
    // [...]
```

### Processing all values of all arguments at once

Useful when all arguments must have the same processing, and ignore values that cannot be converted to a certain type.

- `visitNumbers`(args: Arg[], callback: (arg: { value: number, format?: string }) => void, locale: Locale): void

```javascript
export const MEDIAN = {
  description: "Median value in a numeric dataset.",
  args: [
    arg(
      "value1 (any, range)",
      "The first value or range to consider when calculating the median value."
    ),
    arg(
      "value2 (any, range, repeating)",
      "Additional values or ranges to consider when calculating the median value."
    ),
  ],
  compute: function (...values) {
    const data = [];
    visitNumbers(values, (value) => data.push(value), this.locale);
    return {
      value: centile(data, { value: 0.5 }, true, this.locale),
      format: inferFormat(data[0]),
    };
  },
};
```

see [add plugin](../doc/extending/plugin.md)

## Custom external dependency

You can provide any custom external dependencies to your functions in the `Model`'s config. They are given to the function evaluation context.

Let's say you have a `user` service with the currently logged in user.
The example below shows how the service can be used in a custom function.

```ts
const model = new Model(data, {
  custom: {
    userService: services.user,
  },
});
addFunction("USER.NAME", {
  description: "Return the current user name",
  compute: function () {
    return this.userService.getUserName();
  },
  args: [],
});
```

## Connecting to an external API

This section provides a step-by-step guide on implementing a function that connects to an external API in the o-spreadsheet library.

To illustrate the process, let's create a simple function called `CURRENCY.RATE` that returns the exchange rate between two currencies, such as `USD` and `EUR`.

Here is the basic structure of our `CURRENCY.RATE` function:

```ts
addFunction("CURRENCY.RATE", {
  description:
    "This function takes two currency codes as input and returns the exchange rate from the first currency to the second as a floating-point number.",
  args: [
    arg("currency_from (string)", "The code of the first currency."),
    arg("currency_to (string)", "The code of the second currency."),
  ],
  compute: function (currencyFrom, currencyTo) {
    // TODO: Implement the function logic here
  },
});
```

The `compute` function inside the function definition can use external dependencies available in its evaluation context. Refer to the [Custom external dependency](#custom-external-dependency) section for more details on how to implement data fetching and caching in your preferred manner.

To adhere to the o-spreadsheet's architecture, we'll use a dedicated [plugin](./extending/architecture.md#plugins) for this purpose. The `compute` function can access relevant data using its getters.

First, let's create the `CurrencyPlugin` class that extends `UIPlugin` and registers the necessary getters:

```ts
const { featurePluginRegistry } = o_spreadsheet.registries;
const { UIPlugin, EvaluationError } = o_spreadsheet;

class CurrencyPlugin extends UIPlugin {
  static getters = ["getCurrencyRate"];

  constructor(config) {
    super(config);
  }

  getCurrencyRate(from: string, to: string) {
    // TODO: Implement the logic to retrieve the currency rate
  }
}

featurePluginRegistry.add("currencyPlugin", CurrencyPlugin);
```

Next, we need to update the `compute` function to use the `getCurrencyRate` getter:

```ts
addFunction("CURRENCY.RATE", {
  // ...
  compute: function (currencyFrom, currencyTo) {
    const from = toString(currencyFrom);
    const to = toString(currencyTo);
    return this.getters.getCurrencyRate(from, to);
  },
  // ...
});
```

Now, let's address an issue: **spreadsheet functions are synchronous**. This means that our getter `getCurrencyRate` also needs to return synchronously.

To handle this requirement and enable caching of API results, we'll introduce a simple `cache` data structure within our plugin. Caching is important to avoid making repeated API calls when the function is evaluated multiple times during spreadsheet editing.

The `getCurrencyRate` function reads from the cache and returns the status. If the status is `"missing"`, the `fetch` method handles data fetching and updates the cache. The `getFromCache` and `fetch` methods are described below:

```ts
class CurrencyPlugin extends UIPlugin {
  static getters = ["getCurrencyRate"];

  constructor(config) {
    super(config);
    this.cache = {};
  }

  getCurrencyRate(from: string, to: string) {
    const rate = this.getFromCache(from, to);
    switch (rate.status) {
      case "missing":
        this.fetch(from, to);
        throw new EvaluationError("Loading...");
      case "pending":
        throw new EvaluationError("Loading...");
      case "fulfilled":
        return rate.value;
      case "rejected":
        throw new EvaluationError(rate.error.message);
      default:
        throw new EvaluationError("An unexpected error occurred");
    }
  }
}
```

Let's explore a possible implementation of the `getFromCache` and `fetch` methods:

```ts
class CurrencyPlugin extends UIPlugin {
  // ...

  private getFromCache(from: string, to: string) {
    const cacheKey = `${from}-${to}`;
    if (cacheKey in this.cache) {
      return this.cache[cacheKey];
    }
    return { status: "missing" };
  }

  private fetch(from: string, to: string) {
    const cacheKey = `${from}-${to}`;
    // Mark the value as "pending" in the cache
    this.cache[cacheKey] = { status: "pending" };

    // Assume we have an endpoint `https://api.example.com/rate/<from>/<to>` to fetch the currency rate.
    fetch(`https://api.example.com/rate/${from}/${to}`)
      .then((response) => response.json())
      .then((data) => {
        // Update the cache with the result
        this.cache[cacheKey] = {
          status: "fulfilled",
          value: data.rate,
        };
      })
      .catch((error) => {
        // Update the cache with the error
        this.cache[cacheKey] = {
          status: "rejected",
          error,
        };
      })
      .finally(() => {
        // Trigger a new evaluation when the data is loaded
        this.dispatch("EVALUATE_CELLS");
      });
  }
}
```

Instead of using the native `fetch` method, you can inject your own service through the configuration:

```ts
class CurrencyPlugin extends UIPlugin {
  constructor(config) {
    super(config);
    /**
     * You can add whatever you need to the `config.custom` property during model creation
     */
    this.rateAPI = config.custom.rateAPI;
  }
}
```

By following these steps, you can successfully connect to an external API and implement custom functions in the o-spreadsheet library.
