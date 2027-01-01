// The generated dispatcher runs with the actual pthread memory model.
// Replace the numeric kernel with an exclusive row-ownership witness.
#include <assert.h>
#include <pthread.h>
#include <limits.h>
#include <stdint.h>
#include <stdatomic.h>
#include <string.h>
#define MIN(a,b) ((a)<(b)?(a):(b))
#define GGML_ASSERT assert
#define EMSCRIPTEN_KEEPALIVE
#define emscripten_get_now() 0.0
#include "meter.h"
static const int64_t demand[]={0,1,5,0,2,3,0,1,0,7};
enum { n_as=sizeof demand/sizeof *demand };
static atomic_int atomic_current_chunk[n_as];
static atomic_int seen[n_as][MAX_ROWS];
static pthread_barrier_t barrier;
static int nth,n_ids,nr0;
static int owner;
static void complete(int limit){
    for(int e=0;e<limit;e++)
        for(int row=0;row<nr0;row++)assert(seen[e][row]==demand[e]);
}
static void publish(int first){
    complete(first);
    owner=first;
}
static void consume(int e,int start,int end,int col,int stop){
    assert(e>=owner&&col==0&&stop==demand[e]);
    int position=0;
    for(int k=owner;k<e;k++)position+=demand[k]!=0;
    assert(position<n_ids);
    assert(start>=0&&start<end&&end<=nr0);
    for(int r=start;r<end;r++)assert(!atomic_exchange(&seen[e][r],stop));
}
#define ggml_barrier(...) pthread_barrier_wait(&barrier)
#define vtensor_gather(...) publish(cur_a)
#define ggml_compute_forward_mul_mat_id_one_chunk(dst,src,act,ids,e,a,b,c,d,...) consume(e,a,b,c,d)
static void *execute(void *arg){
    const int ith=(intptr_t)arg;
    const int paged=1;
    for(int e=ith;e<n_as;e+=nth)atomic_current_chunk[e]=nth;
    ggml_barrier();
    #include "entry.h"
    for(int cur_a=0;cur_a<n_as;cur_a++){
        int nr1=demand[cur_a];
        if(!nr1)continue;
        #include "gather.h"
        gathered=(gathered+1)%n_ids;
        #include "schedule.h"
        assert(0);
    }
    return NULL;
}
int main(void){
    for(nth=1;nth<=8;nth*=2)for(n_ids=1;n_ids<=n_as;n_ids++){
        for(nr0=1;nr0<=MAX_ROWS;nr0+=TILE_ROWS-1){
            memset(prism_dispatch,0,sizeof prism_dispatch);
            for(int i=0;i<n_as;i++)for(int r=0;r<nr0;r++)seen[i][r]=0;
            pthread_t workers[nth];
            assert(!pthread_barrier_init(&barrier,NULL,nth));
            for(int i=0;i<nth;i++)assert(!pthread_create(workers+i,NULL,execute,(void *)(intptr_t)i));
            for(int i=0;i<nth;i++)assert(!pthread_join(workers[i],NULL));
            assert(!pthread_barrier_destroy(&barrier));
            complete(n_as);
            int experts=0,columns=0;
            for(int i=0;i<n_as;i++){experts+=demand[i]!=0;columns+=demand[i];}
            int groups=(experts+n_ids-1)/n_ids;
            assert(prism_dispatch[prism_experts]==experts&&prism_dispatch[prism_columns]==columns);
            assert(prism_dispatch[prism_tiles]==experts*((nr0+TILE_ROWS-1)/TILE_ROWS));
            assert(prism_dispatch[prism_groups]==groups&&prism_dispatch[prism_observed]==groups-1);
        }
    }
}
