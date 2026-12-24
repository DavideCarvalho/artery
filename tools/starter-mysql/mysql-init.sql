-- Run once, when the database is first made. The tests make a database each, named
-- artery_scratch_..., and drop it: the account needs every right on those and no others.
GRANT ALL PRIVILEGES ON `artery\_scratch\_%`.* TO 'app'@'%';
