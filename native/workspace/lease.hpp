// The parent prices all private workers at the same admission boundary.
// This pipe carries dimensions and byte counts only. The queue thread is
// the sole requester and cannot allocate until its reservation is recorded.
#include <cstdio>
#include <cinttypes>
#include <unistd.h>
#include <limits>
#include <stdexcept>

static uint64_t prism_pages(uint64_t bytes) {
    const long page = sysconf(_SC_PAGESIZE);
    if (page <= 0 || !bytes || bytes > std::numeric_limits<uint64_t>::max() - uint64_t(page - 1))
        throw std::runtime_error("Invalid workspace extent");
    return ((bytes + page - 1) / page) * page;
}

static uint64_t prism_claim(uint64_t minimum, uint64_t requested, unsigned width) {
    if (minimum > requested || !width) throw std::runtime_error("Inconsistent graph demand");
    std::fprintf(stderr,"PRISM_NEED %" PRIu64 " %" PRIu64 " %u\n",minimum,requested,width);
    std::fflush(stderr);
    uint64_t granted;
    if (std::fread(&granted,sizeof(granted),1,stdin) != 1 ||
        granted < minimum || granted > requested)
        throw std::runtime_error("No admissible Prism workspace");
    return granted;
}
