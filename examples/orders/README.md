# orders

An order that survives its process. A durable workflow charges it, waits for an approval,
packs it and ships it; permissions say who may approve, and a feature flag picks the carrier.
Everything is in one SQLite file.

```sh
blood build artery.examples.orders.main -o orders
./orders place 7
./orders work            # charges, then waits
./orders approve 7 ana   # bruno may not
./orders express on
./orders work            # packs and ships
./orders show 7
```

Kill `work` at any moment, `kill -9` included, and run it again: the steps that finished do not
run again. The one that was running does, which is why `charge` uses `ctx.step_key()`.

`examples/orders/try.sh` does all of this, with the kill in the middle of packing.

The workflow, `fulfil` in `main.blood`, is an ordinary function whose steps use the database.
There is no real payment provider here: `charge` writes a row.
