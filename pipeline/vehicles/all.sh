#!/bin/sh
# Reconstruit tous les vehicules en parallele, puis l'index
cd "$(dirname "$0")"; for t in ${@:-citadine electrique micro berline break crossover suv fourgon ancienne bus tracteur velo}; do node build.mjs $t & done; wait; node build.mjs __index
